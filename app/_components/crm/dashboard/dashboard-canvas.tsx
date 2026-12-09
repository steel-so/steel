'use client'

import {
  Add01Icon,
  Delete02Icon,
  FilterIcon,
  PencilEdit02Icon,
  Tick02Icon,
} from '@hugeicons-pro/core-stroke-rounded'
import * as React from 'react'
import ReactGridLayout, {
  type Layout,
  useContainerWidth,
} from 'react-grid-layout'
import {
  compactLayout,
  findFreeSlot,
  isCompactWidth,
} from '@/app/_components/crm/dashboard/compact-layout'
import {
  DashboardFilterBar,
  useDashboardFilterValues,
} from '@/app/_components/crm/dashboard/dashboard-filter-bar'
import { useFilterOptions } from '@/app/_components/crm/dashboard/dashboard-filter-options'
import {
  activeFiltersOf,
  applyDashboardFilters,
} from '@/app/_components/crm/dashboard/dashboard-filters'
import { DashboardFiltersDialog } from '@/app/_components/crm/dashboard/dashboard-filters-settings'
import { DashboardScreens } from '@/app/_components/crm/dashboard/dashboard-screens'
import { WidgetError } from '@/app/_components/crm/dashboard/widget-error'
import { WidgetPanel } from '@/app/_components/crm/dashboard/widget-panel'
import {
  pageOfWidget,
  widgetTitle,
} from '@/app/_components/crm/dashboard/widget-title'
import { WidgetView } from '@/app/_components/crm/dashboard/widget-view'
import { useCan } from '@/app/_components/workspace/workspace-permissions'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import { ConfirmAction } from '@/components/ui/confirm-action'
import { notify } from '@/lib/notify'
import { cn } from '@/lib/utils'
import {
  updateCrmDashboardSettings,
  useCrmDashboard,
} from '@/src/hooks/use-crm-dashboard'
import {
  applyCrmDashboardWidgetLayout,
  deleteCrmDashboardWidget,
  useCrmDashboardWidgets,
} from '@/src/hooks/use-crm-dashboard-widget'
import {
  type CrmDashboardSettings,
  CrmDashboardSettingsSchema,
} from '@/src/schemas/crm-dashboard.schema'
import type { CrmDashboardWidgetDTO } from '@/types/crm-dashboard'

const COLS = 12
const ROW_HEIGHT = 40

function layoutSignature(layout: Layout): string {
  return layout
    .map((item) => `${item.i}:${item.x},${item.y},${item.w},${item.h}`)
    .sort()
    .join('|')
}

const DEFAULT_SETTINGS: CrmDashboardSettings = CrmDashboardSettingsSchema.parse(
  {},
)

export function DashboardCanvas({
  workspaceId,
  dashboardId,
  basePath = 'crm',
}: {
  workspaceId: string
  dashboardId: string
  /** Segmento de módulo da API (`crm` ou `whatsapp`). */
  basePath?: string
}) {
  const {
    widgets: allWidgets,
    setWidgets,
    isLoading,
    error: widgetsError,
    refetch: refetchWidgets,
  } = useCrmDashboardWidgets(workspaceId, dashboardId, basePath)
  const { width, containerRef, mounted } = useContainerWidth()
  // As telas são do CRM (o painel de Vendas vive lá).
  const isCrm = basePath === 'crm'
  const { dashboard, setDashboard } = useCrmDashboard(
    workspaceId,
    dashboardId,
    basePath,
  )
  const settings = dashboard?.settings ?? DEFAULT_SETTINGS
  const canConfigure = useCan(
    basePath === 'servicedesk' ? 'sd-dashboards' : 'dashboards',
    'EDIT',
  )
  const filters = React.useMemo(
    () => settings.filters ?? [],
    [settings.filters],
  )
  const filterValues = useDashboardFilterValues(filters)
  const activeFilters = React.useMemo(
    () => activeFiltersOf(filters, filterValues.values),
    [filters, filterValues.values],
  )
  const filtered = React.useMemo(
    () =>
      new Map(
        allWidgets.map((w) => [w.id, applyDashboardFilters(w, activeFilters)]),
      ),
    [allWidgets, activeFilters],
  )
  const filterOptions = useFilterOptions(workspaceId, allWidgets, filters)
  const [filtersOpen, setFiltersOpen] = React.useState(false)
  const pageCount = settings.pages.length
  const [page, setPage] = React.useState(0)
  const currentPage = Math.min(page, pageCount - 1)

  const widgets = React.useMemo(
    () => allWidgets.filter((w) => pageOfWidget(w, pageCount) === currentPage),
    [allWidgets, pageCount, currentPage],
  )
  const counts = React.useMemo(
    () =>
      settings.pages.map(
        (_, index) =>
          allWidgets.filter((w) => pageOfWidget(w, pageCount) === index).length,
      ),
    [allWidgets, settings.pages, pageCount],
  )

  const [editMode, setEditMode] = React.useState(false)
  const [panelOpen, setPanelOpen] = React.useState(false)
  const [editing, setEditing] = React.useState<CrmDashboardWidgetDTO | null>(
    null,
  )

  async function saveSettings(next: CrmDashboardSettings) {
    const previous = dashboard
    if (dashboard) setDashboard({ ...dashboard, settings: next })
    try {
      setDashboard(
        await updateCrmDashboardSettings(
          workspaceId,
          dashboardId,
          next,
          basePath,
        ),
      )
    } catch (error) {
      setDashboard(previous)
      notify.error(error)
    }
  }

  /** Remove uma tela: apaga os widgets dela e sobe as telas seguintes. */
  async function removeScreen(index: number) {
    const doomed = allWidgets.filter(
      (w) => pageOfWidget(w, pageCount) === index,
    )
    for (const widget of doomed) {
      const res = await deleteCrmDashboardWidget(
        workspaceId,
        dashboardId,
        widget.id,
        basePath,
      )
      if (!res.ok) {
        notify.error(res.message ?? 'Não foi possível remover a tela.')
        return
      }
    }
    const moved: CrmDashboardWidgetDTO[] = []
    const shifted = allWidgets
      .filter((w) => !doomed.includes(w))
      .map((w) => {
        const p = pageOfWidget(w, pageCount)
        if (p <= index) return w
        const next = { ...w, page: p - 1 }
        moved.push(next)
        return next
      })
    setWidgets(shifted)
    if (moved.length > 0) {
      await applyCrmDashboardWidgetLayout(
        workspaceId,
        dashboardId,
        moved.map((w) => ({
          id: w.id,
          x: w.x,
          y: w.y,
          w: w.w,
          h: w.h,
          page: w.page,
        })),
        basePath,
      )
    }
    setPage(Math.max(0, index - 1))
    await saveSettings({
      ...settings,
      pages: settings.pages.filter((_, i) => i !== index),
    })
  }

  // Celular: uma ou duas colunas, sem edição (o layout salvo é o do desktop).
  const compact = mounted && isCompactWidth(width)

  const layout: Layout = React.useMemo(
    () =>
      compact
        ? compactLayout(widgets)
        : widgets.map((w) => ({
            i: w.id,
            x: w.x,
            y: w.y,
            w: w.w,
            h: w.h,
            minW: 2,
            // CHART precisa de altura mínima maior: com menos espaço, eixo/legenda
            // dos gráficos nivo se sobrepõem aos tick labels.
            minH: w.type === 'CHART' ? 5 : 3,
          })),
    [widgets, compact],
  )

  const lastSig = React.useRef('')
  React.useEffect(() => {
    lastSig.current = layoutSignature(layout)
  }, [layout])

  const persistTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null)

  const handleLayoutChange = React.useCallback(
    (next: Layout) => {
      if (!editMode || compact) return
      const sig = layoutSignature(next)
      if (sig === lastSig.current) return
      lastSig.current = sig

      setWidgets((prev) =>
        prev.map((w) => {
          const item = next.find((n) => n.i === w.id)
          return item ? { ...w, x: item.x, y: item.y, w: item.w, h: item.h } : w
        }),
      )

      if (persistTimer.current) clearTimeout(persistTimer.current)
      persistTimer.current = setTimeout(() => {
        void applyCrmDashboardWidgetLayout(
          workspaceId,
          dashboardId,
          next.map((item) => ({
            id: item.i,
            x: item.x,
            y: item.y,
            w: item.w,
            h: item.h,
          })),
          basePath,
        )
      }, 600)
    },
    [editMode, compact, workspaceId, dashboardId, basePath, setWidgets],
  )

  const findSlot = React.useCallback(
    (size: { w: number; h: number }) => findFreeSlot(widgets, size, COLS),
    [widgets],
  )

  function openNew() {
    setEditing(null)
    setPanelOpen(true)
  }

  function openEdit(widget: CrmDashboardWidgetDTO) {
    setEditing(widget)
    setPanelOpen(true)
  }

  async function handleDelete(widget: CrmDashboardWidgetDTO) {
    const previous = allWidgets
    setWidgets((prev) => prev.filter((w) => w.id !== widget.id))
    const res = await deleteCrmDashboardWidget(
      workspaceId,
      dashboardId,
      widget.id,
      basePath,
    )
    if (!res.ok) {
      setWidgets(previous)
      notify.error(res.message ?? 'Não foi possível remover o widget.')
    }
  }

  return (
    <div className='flex h-full flex-col'>
      <div className='flex shrink-0 flex-wrap items-center justify-end gap-2 border-b px-4 py-2'>
        {dashboard?.title ? (
          <h1
            title={dashboard.title}
            className='mr-auto min-w-0 max-w-full truncate font-semibold text-base'
          >
            {dashboard.title}
          </h1>
        ) : null}
        {isCrm && dashboard ? (
          <div
            data-tour='crm-dashboard-screens'
            className={cn('min-w-0', !dashboard.title && 'mr-auto')}
          >
            <DashboardScreens
              settings={settings}
              current={currentPage}
              counts={counts}
              onSelect={setPage}
              onChange={(next) => void saveSettings(next)}
              onRemove={(index) => void removeScreen(index)}
            />
          </div>
        ) : null}
        {canConfigure ? (
          <Button
            variant='outline'
            size='sm'
            onClick={() => setFiltersOpen(true)}
          >
            <SteelIcon icon={FilterIcon} strokeWidth={2} />
            Filtros do painel
          </Button>
        ) : null}
        <Button
          variant='outline'
          size='sm'
          onClick={openNew}
          data-tour='crm-dashboard-add'
        >
          <SteelIcon icon={Add01Icon} strokeWidth={2} />
          Adicionar widget
        </Button>
        <Button
          variant={editMode ? 'default' : 'outline'}
          size='sm'
          onClick={() => setEditMode((v) => !v)}
          data-tour='crm-dashboard-layout'
        >
          <SteelIcon
            icon={editMode ? Tick02Icon : PencilEdit02Icon}
            strokeWidth={2}
          />
          {editMode ? 'Concluir' : 'Editar layout'}
        </Button>
      </div>

      <DashboardFilterBar
        filters={filters}
        values={filterValues.values}
        options={filterOptions}
        onChange={filterValues.setValue}
        onClear={filterValues.clear}
      />

      <div
        ref={containerRef}
        data-tour='crm-dashboard-grid'
        className='min-h-0 flex-1 overflow-auto p-3'
      >
        {widgetsError && allWidgets.length === 0 && !isLoading ? (
          <WidgetError
            message={widgetsError}
            onRetry={() => void refetchWidgets()}
            className='h-[60vh]'
          />
        ) : null}

        {widgets.length === 0 && !isLoading && !widgetsError ? (
          <div className='flex h-[60vh] flex-col items-center justify-center gap-3 text-center'>
            <p className='text-muted-foreground text-sm'>
              {pageCount > 1
                ? 'Esta tela ainda não tem widgets.'
                : 'Este dashboard ainda não tem widgets.'}
            </p>
            <Button variant='outline' size='sm' onClick={openNew}>
              <SteelIcon icon={Add01Icon} strokeWidth={2} />
              Adicionar primeiro widget
            </Button>
          </div>
        ) : null}

        {mounted && width > 0 && widgets.length > 0 ? (
          <ReactGridLayout
            width={width}
            layout={layout}
            gridConfig={{
              cols: COLS,
              rowHeight: ROW_HEIGHT,
              margin: [12, 12],
              containerPadding: [0, 0],
            }}
            dragConfig={{
              enabled: editMode && !compact,
              handle: '.widget-drag-handle',
            }}
            resizeConfig={{ enabled: editMode && !compact }}
            onLayoutChange={handleLayoutChange}
          >
            {widgets.map((widget) => (
              <div
                key={widget.id}
                className='flex h-full w-full flex-col overflow-hidden rounded-lg border border-border/70 bg-card shadow-sm'
              >
                <div
                  className={cn(
                    'flex shrink-0 items-center justify-between border-b border-border/60 px-3 py-1.5',
                    editMode && 'widget-drag-handle cursor-move bg-muted/40',
                  )}
                >
                  <span
                    title={widgetTitle(widget)}
                    className='line-clamp-2 font-medium text-muted-foreground text-xs uppercase leading-tight tracking-wide'
                  >
                    {widgetTitle(widget)}
                  </span>
                  {(filtered.get(widget.id)?.notApplied.length ?? 0) > 0 ? (
                    <span
                      title={`Filtro não se aplica: ${filtered
                        .get(widget.id)
                        ?.notApplied.map((f) => f.label)
                        .join(', ')}`}
                      className='ml-auto shrink-0 rounded border border-border/70 px-1 text-[10px] text-muted-foreground'
                    >
                      sem filtro
                    </span>
                  ) : null}
                  {editMode ? (
                    <div className='flex items-center gap-0.5'>
                      <Button
                        variant='ghost'
                        size='icon-xs'
                        onClick={() => openEdit(widget)}
                        aria-label='Editar widget'
                      >
                        <SteelIcon icon={PencilEdit02Icon} strokeWidth={2} />
                      </Button>
                      <ConfirmAction
                        trigger={
                          <Button
                            variant='ghost'
                            size='icon-xs'
                            className='text-muted-foreground hover:text-destructive'
                            aria-label='Remover widget'
                          >
                            <SteelIcon icon={Delete02Icon} strokeWidth={2} />
                          </Button>
                        }
                        title='Remover este widget?'
                        description={`"${widgetTitle(widget)}" sai do painel. Não é possível desfazer.`}
                        confirmLabel='Remover'
                        onConfirm={() => handleDelete(widget)}
                      />
                    </div>
                  ) : null}
                </div>
                <div className='min-h-0 flex-1 p-2'>
                  <WidgetView
                    widget={{
                      ...widget,
                      config: (filtered.get(widget.id)?.config ??
                        widget.config) as CrmDashboardWidgetDTO['config'],
                    }}
                    workspaceId={workspaceId}
                  />
                </div>
              </div>
            ))}
          </ReactGridLayout>
        ) : null}
      </div>

      <DashboardFiltersDialog
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        settings={settings}
        widgets={allWidgets}
        onChange={(next) => void saveSettings(next)}
      />

      <WidgetPanel
        open={panelOpen}
        onOpenChange={setPanelOpen}
        workspaceId={workspaceId}
        dashboardId={dashboardId}
        basePath={basePath}
        editing={editing}
        findSlot={findSlot}
        page={currentPage}
        onCreated={(widget) => setWidgets((prev) => [...prev, widget])}
        onUpdated={(widget) =>
          setWidgets((prev) =>
            prev.map((w) => (w.id === widget.id ? widget : w)),
          )
        }
      />
    </div>
  )
}
