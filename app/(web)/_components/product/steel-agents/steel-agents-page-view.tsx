import Link from 'next/link'
import { SteelIcon } from '@/components/icon/icon'
import { JsonLd } from '@/components/seo/json-ld'
import { cn } from '@/lib/utils'
import { PRODUCT_TRUST } from '@/src/config/web-product-pages/shared'
import { steelAgentsPage } from '@/src/config/web-product-pages/steel-agents'
import { productPageJsonLd } from '@/src/lib/seo/product'
import { Reveal } from '../reveal'
import {
  CtaButtons,
  Eyebrow,
  ProductClosingCta,
  SectionHeading,
  VisualFrame,
  WebContainer,
} from '../sections'
import { ProductVisualView } from '../visuals/product-visual'
import { AgentSteps } from './agent-steps'
import { Faq } from './faq'
import { ProductImage } from './product-image'
import { ReadyAgents } from './ready-agents'
import {
  CONNECTED_MODULES,
  CONTROL,
  HERO_BAND,
  SECURITY_BAND,
  TEST_BEFORE,
  TRIGGERS,
} from './steel-agents-content'

/** Section order of the Steel Agents page, top to bottom. */
export const STEEL_AGENTS_SECTIONS = [
  'hero',
  'steps',
  'agents',
  'triggers',
  'test',
  'control',
  'connected',
  'security',
  'faq',
  'cta',
] as const

function Hero() {
  const { hero } = steelAgentsPage
  return (
    <section data-section='hero' className='pt-16 pb-10 sm:pt-24'>
      <WebContainer>
        <Reveal className='mx-auto max-w-4xl space-y-6 text-center'>
          <Eyebrow>{hero.eyebrow}</Eyebrow>
          <h1 className='text-4xl leading-[1.1] font-normal tracking-tight text-balance text-foreground sm:text-5xl lg:text-6xl'>
            {hero.title}
          </h1>
          <p className='mx-auto max-w-2xl text-base text-pretty text-muted-foreground sm:text-lg'>
            {hero.subtitle}
          </p>
          <CtaButtons className='pt-2' />
        </Reveal>
        <div className='mt-14 sm:mt-16'>
          <VisualFrame className='p-4 sm:p-10 lg:px-14'>
            <div className='mx-auto max-w-6xl overflow-hidden rounded-xl'>
              <ProductImage
                priority
                file='hero-produto.webp'
                alt='Tela do Steel Agents com a lista de agentes e uma proposta do agente SLA em risco aguardando aprovação, com botões Aprovar e Recusar.'
                width={1448}
                height={800}
                mobile={{
                  file: 'hero-produto-mobile.webp',
                  width: 536,
                  height: 545,
                }}
              />
            </div>
          </VisualFrame>
        </div>
        <p className='mt-8 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-sm text-muted-foreground'>
          <span>{HERO_BAND.label}:</span>
          {HERO_BAND.modules.map((module) => (
            <span
              key={module}
              className='rounded-full border border-border px-3 py-1 text-foreground'
            >
              {module}
            </span>
          ))}
        </p>
      </WebContainer>
    </section>
  )
}

function Triggers() {
  return (
    <section data-section='triggers' className='bg-muted/40 py-20 sm:py-28'>
      <WebContainer className='space-y-14'>
        <SectionHeading eyebrow={TRIGGERS.eyebrow} title={TRIGGERS.title} />
        <div className='grid gap-6 md:grid-cols-6'>
          {TRIGGERS.items.map((item, index) => (
            <Reveal
              key={item.title}
              delay={index * 80}
              className={cn(
                'flex flex-col gap-5 rounded-2xl border border-border bg-background p-6',
                index < 2 ? 'md:col-span-3' : 'md:col-span-2',
              )}
            >
              <div className='flex min-h-40 items-center justify-center rounded-xl bg-muted/50 p-4'>
                <div className='w-full max-w-sm'>
                  <ProductVisualView visual={item.visual} />
                </div>
              </div>
              <div className='space-y-2'>
                <h3 className='text-lg font-medium text-foreground'>
                  {item.title}
                </h3>
                <p className='text-muted-foreground'>{item.description}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </WebContainer>
    </section>
  )
}

function TestBeforeRelease() {
  return (
    <section data-section='test' className='py-20 sm:py-28'>
      <WebContainer>
        <div className='grid items-center gap-10 lg:grid-cols-2 lg:gap-20'>
          <Reveal className='space-y-6'>
            <Eyebrow>{TEST_BEFORE.eyebrow}</Eyebrow>
            <h2 className='text-3xl leading-tight font-normal tracking-tight text-balance text-foreground sm:text-4xl'>
              {TEST_BEFORE.title}
            </h2>
            <p className='text-base text-muted-foreground sm:text-lg'>
              {TEST_BEFORE.description}
            </p>
            <ul className='space-y-4 pt-4'>
              {TEST_BEFORE.bullets.map((bullet) => (
                <li
                  key={bullet.text}
                  className='flex items-start gap-3 text-foreground'
                >
                  <SteelIcon
                    icon={bullet.icon}
                    size={20}
                    className='mt-0.5 shrink-0'
                  />
                  <span>{bullet.text}</span>
                </li>
              ))}
            </ul>
          </Reveal>
          <Reveal delay={120} className='space-y-6'>
            {TEST_BEFORE.images.map((image) => (
              <div
                key={image.file}
                className='overflow-hidden rounded-2xl border border-border'
              >
                <ProductImage
                  file={image.file}
                  alt={image.alt}
                  width={684}
                  height={320}
                  mobile={image.mobile}
                />
              </div>
            ))}
          </Reveal>
        </div>
      </WebContainer>
    </section>
  )
}

function Control() {
  const cards = [...CONTROL.items, ...CONTROL.extras]
  return (
    <section data-section='control' className='bg-muted/40 py-20 sm:py-28'>
      <WebContainer className='space-y-14'>
        <SectionHeading
          eyebrow={CONTROL.eyebrow}
          title={CONTROL.title}
          subtitle={CONTROL.subtitle}
        />
        <div className='grid gap-6 md:grid-cols-2 lg:grid-cols-3'>
          {cards.map((card, index) => (
            <Reveal
              key={card.title}
              delay={(index % 3) * 80}
              className='flex flex-col overflow-hidden rounded-2xl border border-border bg-background'
            >
              <ProductImage
                file={card.file}
                alt={card.alt}
                width={460}
                height={160}
              />
              <div className='space-y-2 p-6'>
                <h3 className='flex items-center gap-2 text-lg font-medium text-foreground'>
                  <SteelIcon icon={card.icon} size={20} />
                  {card.title}
                </h3>
                <p className='text-muted-foreground'>{card.description}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </WebContainer>
    </section>
  )
}

function ConnectedModules() {
  return (
    <section data-section='connected' className='py-20 sm:py-28'>
      <WebContainer className='space-y-14'>
        <SectionHeading
          eyebrow={CONNECTED_MODULES.eyebrow}
          title={CONNECTED_MODULES.title}
        />
        <div className='grid gap-6 md:grid-cols-2'>
          {CONNECTED_MODULES.items.map((item, index) => (
            <Reveal
              key={item.title}
              delay={(index % 2) * 100}
              className='flex flex-col overflow-hidden rounded-2xl border border-border bg-card'
            >
              <ProductImage
                file={item.file}
                alt={item.alt}
                width={692}
                height={320}
                mobile={{ ...item.mobile, width: 492, height: 320 }}
              />
              <div className='flex flex-1 flex-col gap-2 p-6'>
                <h3 className='text-lg font-medium text-foreground'>
                  {item.title}
                </h3>
                <p className='text-muted-foreground'>{item.description}</p>
                <Link
                  href={item.href}
                  aria-label={`Saiba mais: ${item.title}`}
                  className='mt-auto pt-2 font-medium text-foreground underline-offset-4 hover:underline'
                >
                  Saiba mais →
                </Link>
              </div>
            </Reveal>
          ))}
        </div>
      </WebContainer>
    </section>
  )
}

function SecurityBand() {
  return (
    <section data-section='security' className='bg-muted/40 py-16 sm:py-24'>
      <WebContainer className='space-y-10'>
        <Reveal className='grid gap-4 lg:grid-cols-2 lg:gap-20'>
          <h2 className='text-3xl leading-tight font-normal tracking-tight text-balance text-foreground sm:text-4xl'>
            {SECURITY_BAND.title}
          </h2>
          <p className='text-base text-muted-foreground sm:text-lg'>
            {PRODUCT_TRUST.description}
          </p>
        </Reveal>
        <ul className='grid gap-8 md:grid-cols-3'>
          {PRODUCT_TRUST.cards.map((card, index) => (
            <li key={card.kind} className='space-y-3'>
              <SteelIcon
                icon={SECURITY_BAND.icons[index]}
                size={28}
                className='text-foreground'
              />
              <h3 className='text-lg font-medium text-foreground'>
                {card.title}
              </h3>
              <p className='text-muted-foreground'>{card.description}</p>
              <Link
                href={card.link.href}
                className='inline-block font-medium text-foreground underline-offset-4 hover:underline'
              >
                {card.link.label} →
              </Link>
            </li>
          ))}
        </ul>
      </WebContainer>
    </section>
  )
}

/** The Steel Agents product page: its own layout, same shared blocks. */
export function SteelAgentsPageView() {
  return (
    <>
      <JsonLd data={productPageJsonLd(steelAgentsPage)} />
      <main
        data-template='steel-agents'
        className='flex w-full flex-1 flex-col overflow-x-clip'
      >
        <Hero />
        <AgentSteps />
        <ReadyAgents />
        <Triggers />
        <TestBeforeRelease />
        <Control />
        <ConnectedModules />
        <SecurityBand />
        <Faq />
        <ProductClosingCta page={steelAgentsPage} />
      </main>
    </>
  )
}
