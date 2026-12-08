import {
  Body,
  Button,
  Container,
  Head,
  Html,
  Img,
  Link,
  Preview,
  Section,
  Tailwind,
  Text,
} from 'react-email'
import { baseEmailUrl } from '@/lib/base-email-url'
import { EmailFooter } from '../_components/email-footer'

/** E-mail copy of a CRM notification (the catalog's e-mail channel). */
export interface CrmNotificationEmailProps {
  username: string
  workspaceName: string
  title: string
  body: string
  /** Absolute link to the record. */
  url: string
}

export const CrmNotificationEmail = ({
  username,
  workspaceName,
  title,
  body,
  url,
}: CrmNotificationEmailProps) => (
  <Html>
    <Head />
    <Tailwind>
      <Body className='bg-[#f4f5f5] font-sans py-6'>
        <Preview>Steel | {title}</Preview>
        <Container className='bg-white mx-auto py-10 px-6 max-w-140'>
          <Img
            width={120}
            height={33.8}
            className='mb-10'
            src={`${baseEmailUrl}/brand/logo-email.png`}
            alt='Steel'
          />
          <Section>
            <Text className='text-2xl leading-6.5'>
              <strong>{title}</strong>
            </Text>
            <Text className='text-[14px] leading-6.5 font-light'>
              Olá, {username}. {body}
            </Text>
            <Text className='text-[14px] leading-6.5 font-light'>
              Aviso do CRM do workspace{' '}
              <strong className='font-semibold'>{workspaceName}</strong>.
            </Text>
          </Section>
          <Section className='my-5'>
            <Button
              className='rounded-sm py-3 px-2.5 bg-[#2893cc] text-white text-center font-semibold'
              style={{ width: '-webkit-fill-available' }}
              href={url}
            >
              Abrir no Steel
            </Button>
          </Section>
          <Section>
            <Text className='text-[14px] leading-6.5 font-light'>
              Ou copie e cole este endereço no seu navegador:{' '}
              <Link href={url}>{url}</Link>
            </Text>
            <Text className='text-[12px] leading-5 font-light text-[#6b7280]'>
              Você escolhe quais avisos do CRM recebe em Configurações ›
              Notificações.
            </Text>
          </Section>
          <EmailFooter />
        </Container>
      </Body>
    </Tailwind>
  </Html>
)

export default CrmNotificationEmail
