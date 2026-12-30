import { logger } from '@/lib/axiom/logger'
import { wrapUntrusted } from '@/src/lib/ai/guardrails/injection'
import { ok, type Result } from '@/src/lib/result'
import {
  type ConversationInsights,
  hasInsightsContent,
  INSIGHTS_JSON_SCHEMA,
  insightsSystemPrompt,
  matchCatalogProduct,
  parseInsightsResponse,
} from '@/src/lib/whatsapp/conversation-insights'
import { readableText } from '@/src/lib/whatsapp/transcript'
import { WhatsAppAiConfigRepository } from '@/src/repositories/whatsapp-ai-config.repository'
import { WhatsAppConversationRepository } from '@/src/repositories/whatsapp-conversation.repository'
import { WhatsAppConversationInsightsRepository } from '@/src/repositories/whatsapp-conversation-insights.repository'
import { WhatsAppMessageRepository } from '@/src/repositories/whatsapp-message.repository'
import { AiUsageService } from './ai-usage.service'
import { WhatsAppConversationLinkService } from './whatsapp-conversation-link.service'

const INSIGHTS_MESSAGE_SAMPLE = 30

/**
 * AI reading of an attendance: needs, questions, objections, buying intent
 * and the product of interest. Runs on the cheap classification model of the
 * workspace (the sentiment feature) and never throws; no AI, no quota or a
 * provider failure just yield `null`.
 */
export const WhatsAppInsightsService = {
  async analyze(
    conversationId: string,
  ): Promise<Result<ConversationInsights | null>> {
    const found =
      await WhatsAppConversationRepository.findByIdRaw(conversationId)
    if (!found.ok) return found
    const conversation = found.value
    if (!conversation) return ok(null)
    const { workspaceId } = conversation

    const aiConfig =
      await WhatsAppAiConfigRepository.findByWorkspace(workspaceId)
    if (!aiConfig.ok) return aiConfig
    if (!aiConfig.value) return ok(null)

    const latest = await WhatsAppMessageRepository.listLatestByConversation(
      conversationId,
      INSIGHTS_MESSAGE_SAMPLE,
    )
    if (!latest.ok) return latest
    const transcript = latest.value
      .filter(readableText)
      .reverse()
      .map(
        (m) =>
          `${m.direction === 'IN' ? 'Cliente' : 'Atendimento'}: ${readableText(m)}`,
      )
      .join('\n')
    if (!latest.value.some((m) => m.direction === 'IN' && readableText(m))) {
      return ok(null)
    }

    const catalog =
      await WhatsAppConversationInsightsRepository.listActiveProducts(
        workspaceId,
      )
    if (!catalog.ok) return catalog

    const prepared = await AiUsageService.prepare(
      workspaceId,
      'WHATSAPP_SENTIMENT',
    )
    if (!prepared.ok) return ok(null)
    const call = prepared.value

    let insights: ConversationInsights | null
    try {
      const response = await call.provider.chat({
        model: call.model.model,
        system: insightsSystemPrompt(catalog.value.map((p) => p.name)),
        messages: [
          {
            role: 'user',
            content: wrapUntrusted(transcript, 'whatsapp_conversation'),
          },
        ],
        jsonSchema: {
          name: 'conversation_insights',
          schema: INSIGHTS_JSON_SCHEMA,
        },
      })
      await AiUsageService.record(call, {
        workspaceId,
        userId: null,
        usage: response.usage,
      })
      insights = parseInsightsResponse(response.text)
    } catch (error) {
      logger.warn('whatsapp.insights_failed', {
        component: 'WhatsAppInsightsService',
        workspaceId,
        conversationId,
        message: error instanceof Error ? error.message : String(error),
      })
      return ok(null)
    }
    if (!insights) return ok(null)

    const product = matchCatalogProduct(insights.interestProduct, catalog.value)
    insights = {
      ...insights,
      interestProduct: product?.name ?? insights.interestProduct,
      interestProductId: product?.id ?? null,
    }

    const saved = await WhatsAppConversationInsightsRepository.saveInsights(
      conversationId,
      insights,
    )
    if (!saved.ok) return saved

    if (product && hasInsightsContent(insights)) {
      const link = await WhatsAppConversationLinkService.link(conversationId)
      if (link.ok && link.value.leadId) {
        await WhatsAppConversationInsightsRepository.addLeadInterestProduct(
          link.value.leadId,
          product.id,
        )
      }
    }
    return ok(insights)
  },
}
