import type { TourDefinition } from '../../types'
import { chatTour } from './chat'
import { memoryTour } from './memory'
import { proceduresEditorTour } from './procedures-editor'
import { skillsTour } from './skills'

export const AI_TOURS: readonly TourDefinition[] = [
  chatTour,
  proceduresEditorTour,
  skillsTour,
  memoryTour,
]
