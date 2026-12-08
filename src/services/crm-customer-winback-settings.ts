import { validationError } from '@/src/errors'
import { err, ok, type Result } from '@/src/lib/result'
import { CrmCustomerCampaignRepository } from '@/src/repositories/crm-customer-campaign.repository'
import { CrmSettingsRepository } from '@/src/repositories/crm-settings.repository'
import type { UpdateCrmSettingsDTO } from '@/src/schemas/crm-settings.schema'

/**
 * Rules of the win-back settings, checked before they are saved: the chosen
 * campaign must be a RELATIONSHIP campaign of the workspace, and the trigger
 * cannot be on without one.
 */
export async function validateWinbackSettings(
  workspaceId: string,
  dto: Pick<
    UpdateCrmSettingsDTO,
    'customerWinbackEnabled' | 'customerWinbackCampaignId'
  >,
): Promise<Result<void>> {
  const { customerWinbackEnabled, customerWinbackCampaignId } = dto
  if (
    customerWinbackEnabled === undefined &&
    customerWinbackCampaignId === undefined
  ) {
    return ok(undefined)
  }

  let campaignId = customerWinbackCampaignId
  if (campaignId === undefined) {
    const current = await CrmSettingsRepository.findByWorkspace(workspaceId)
    if (!current.ok) return current
    campaignId = current.value?.customerWinbackCampaignId ?? null
  }

  if (customerWinbackEnabled === true && !campaignId) {
    return err(validationError('Escolha a campanha de recuperação'))
  }
  if (customerWinbackCampaignId) {
    const campaign =
      await CrmCustomerCampaignRepository.findRelationshipCampaign(
        workspaceId,
        customerWinbackCampaignId,
      )
    if (!campaign.ok) return campaign
    if (!campaign.value) {
      return err(
        validationError(
          'A campanha de recuperação precisa ser uma campanha de relacionamento deste workspace',
        ),
      )
    }
  }
  return ok(undefined)
}
