import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Migrations run before the deploy, so the previous app version keeps running
 * on the new schema (and stays on it after a rollback). This is a textual scan
 * for the statements that usually break it; it does not run the old code.
 *
 * Not detected: new UNIQUE/CHECK/FK constraints or unique indexes on existing
 * tables, removed enum values without a type swap, data backfills and deletes,
 * lock time, and SQL built dynamically inside strings.
 */

const migrationsDir = join(__dirname, '../../../prisma/migrations')

/**
 * Migrations that were already destructive when the scan was introduced; they
 * are applied and immutable. Add a folder here only for a deliberate contract
 * step, after the release that stopped using the old shape is in production.
 */
const BASELINE = new Set([
  '20260306150817',
  '20260321161311_add_workspace_timestamps',
  '20260505120000_add_memberships',
  '20260527175635_sticky_note_color_and_json_content',
  '20260622162940_add_user_username_and_cover_image',
  '20260703131341_plan_tiers_free_business',
  '20260718164937_add_whatsapp_connection_webhook_secret',
  '20260723235959_crm_workflow_graph_engine',
  '20260724040000_crm_social_oauth',
  '20260818190000_crm_proposal_fixed_sections',
  '20260818191500_crm_proposal_template_logo_url',
  '20260828022843_crm_landing_page_sections',
  '20260831191719_crm_lead_stage_pipeline',
  '20261021120000_whatsapp_ai_campaigns',
  '20261027185134_better_auth_17_oauth_provider',
  '20261031140000_remove_crm_meeting_booking',
  '20261031140000_remove_pwa_push',
  '20261031140000_remove_sd_remote_access',
  '20261031140000_remove_whatsapp_catalog_ecommerce',
  '20261031141000_remove_sd_inventory_agent',
  '20261031180000_remove_prospecting_agent',
  '20261031190000_remove_instagram_messenger_channels',
  '20261031190000_remove_social_x_linkedin',
  '20261114120000_remove_legacy_landing_pages',
  '20261124180000_whatsapp_crm_outbound',
  '20261208190000_crm_funnel_stages',
  '20261223100000_crm_automation_engine_core',
])

const IDENTIFIER = String.raw`(?:"[^"]+"|\w+)(?:\.(?:"[^"]+"|\w+))?`

const bareName = (name: string) =>
  (name.split('.').at(-1) ?? name).replaceAll('"', '')

function destructiveStatements(sql: string): string[] {
  const code = sql
    .replace(/--[^\n]*/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/'(?:[^']|'')*'/g, "''")
  const createTable = new RegExp(
    String.raw`\bCREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(${IDENTIFIER})`,
    'gi',
  )
  const alterTable = new RegExp(
    String.raw`\bALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?(${IDENTIFIER})`,
    'i',
  )
  const created = new Set(
    [...code.matchAll(createTable)].map((match) => bareName(match[1])),
  )
  const found: string[] = []

  for (const statement of code.split(';')) {
    if (/\bDROP\s+TABLE\b/i.test(statement)) found.push('DROP TABLE')
    const alter = alterTable.exec(statement)
    if (!alter) {
      if (/\bALTER\s+TYPE\b[\s\S]*\bRENAME\b/i.test(statement)) {
        found.push('RENAME')
      }
      continue
    }
    if (created.has(bareName(alter[1]))) continue

    const clauses = statement
      .slice(alter.index + alter[0].length)
      .split(/,(?![^()]*\))/)
    for (const clause of clauses) {
      if (/\bDROP\s+COLUMN\b/i.test(clause)) found.push('DROP COLUMN')
      else if (/\bRENAME\b(?!\s+CONSTRAINT)/i.test(clause)) {
        found.push('RENAME')
      } else if (/\bSET\s+NOT\s+NULL\b/i.test(clause)) {
        found.push('SET NOT NULL')
      } else if (/\bDROP\s+DEFAULT\b/i.test(clause)) {
        found.push('DROP DEFAULT')
      } else if (
        /\bALTER\s+COLUMN\s+(?:"[^"]+"|\w+)\s+(?:SET\s+DATA\s+)?TYPE\b/i.test(
          clause,
        )
      ) {
        found.push('ALTER COLUMN TYPE')
      } else if (
        /\bADD\s+COLUMN\b/i.test(clause) &&
        /\bNOT\s+NULL\b/i.test(clause) &&
        !/\b(DEFAULT|GENERATED|SERIAL|BIGSERIAL)\b/i.test(clause)
      ) {
        found.push('ADD NOT NULL WITHOUT DEFAULT')
      }
    }
  }
  return found
}

const folders = readdirSync(migrationsDir).filter((entry) =>
  statSync(join(migrationsDir, entry)).isDirectory(),
)

describe('migrations stay compatible with the previous app version', () => {
  it('has no destructive statement in a new migration', () => {
    const offenders = folders
      .filter((folder) => !BASELINE.has(folder))
      .flatMap((folder) =>
        destructiveStatements(
          readFileSync(join(migrationsDir, folder, 'migration.sql'), 'utf8'),
        ).map((statement) => `${folder}: ${statement}`),
      )

    expect(offenders).toEqual([])
  })

  it.each([
    ['DROP TABLE "leads";', 'DROP TABLE'],
    ['ALTER TABLE "leads" DROP COLUMN "name";', 'DROP COLUMN'],
    ['ALTER TABLE "leads" RENAME COLUMN "name" TO "title";', 'RENAME'],
    ['ALTER TABLE "leads" RENAME TO "prospects";', 'RENAME'],
    ['ALTER TYPE "Stage" RENAME TO "Stage_old";', 'RENAME'],
    ['ALTER TABLE "leads" ALTER COLUMN "name" SET NOT NULL;', 'SET NOT NULL'],
    ['ALTER TABLE "leads" ALTER COLUMN "name" DROP DEFAULT;', 'DROP DEFAULT'],
    [
      'ALTER TABLE "leads" ALTER COLUMN "score" SET DATA TYPE TEXT;',
      'ALTER COLUMN TYPE',
    ],
    [
      'ALTER TABLE "leads" ADD COLUMN "ok" TEXT, ADD COLUMN "owner" TEXT NOT NULL;',
      'ADD NOT NULL WITHOUT DEFAULT',
    ],
  ])('flags %s', (sql, expected) => {
    expect(destructiveStatements(sql)).toEqual([expected])
  })

  it.each([
    'ALTER TABLE "leads" ADD COLUMN "note" TEXT;',
    'ALTER TABLE "leads" ADD COLUMN "score" DECIMAL(10,2) NOT NULL DEFAULT 0;',
    'CREATE TABLE "t" ("id" TEXT NOT NULL); ALTER TABLE "t" ALTER COLUMN "id" SET NOT NULL;',
    'ALTER TABLE "leads" DROP CONSTRAINT "leads_owner_fkey";',
    '-- DROP TABLE "leads";\nCREATE INDEX "i" ON "leads"("name");',
  ])('accepts %s', (sql) => {
    expect(destructiveStatements(sql)).toEqual([])
  })
})
