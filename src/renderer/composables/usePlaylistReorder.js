import { shallowRef } from 'vue'

/**
 * @template T
 * @param {import('vue').Ref<T[]>} items
 */
export function usePlaylistReorder(items) {
  const draggedItem = shallowRef(null)
  const draggedIndex = shallowRef(-1)
  let originalOrder = null
  let previewOrder = null

  /** @param {T} item */
  function startReorder(item) {
    originalOrder = items.value
    draggedIndex.value = originalOrder.indexOf(item)
    draggedItem.value = item
  }

  /** @param {number} targetIndex */
  function previewReorder(targetIndex) {
    const reordered = items.value.slice()
    reordered.splice(targetIndex, 0, reordered.splice(draggedIndex.value, 1)[0])
    draggedIndex.value = targetIndex
    previewOrder = reordered
    items.value = reordered
  }

  function finishReorder(saveUnchanged = false) {
    if (!originalOrder) { return null }

    const order = previewOrder
    const changed = originalOrder[draggedIndex.value] !== draggedItem.value
    resetReorder()
    return saveUnchanged || changed ? order : null
  }

  function cancelReorder() {
    if (!originalOrder) { return }

    items.value = originalOrder
    resetReorder()
  }

  function resetReorder() {
    originalOrder = null
    previewOrder = null
    draggedIndex.value = -1
    draggedItem.value = null
  }

  return { draggedItem, draggedIndex, startReorder, previewReorder, finishReorder, cancelReorder }
}
