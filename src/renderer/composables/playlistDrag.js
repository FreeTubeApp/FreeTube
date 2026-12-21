import { onBeforeUnmount, ref, shallowRef } from 'vue'

// reorder state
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

// autoscroll
export const DRAG_SCROLL = { intervalMs: 25, edgeRatio: 0.2, viewportEdgeSize: 16, slowSpeed: 120, fastSpeed: 1480 }

/** @param {(offset: number) => void} scroll */
export function useDragScroll(scroll) {
  let speed = 0
  let interval = null

  /** @param {number} nextSpeed */
  function setSpeed(nextSpeed) {
    speed = nextSpeed

    if (!speed) {
      clearInterval(interval)
      interval = null
    } else if (interval === null) {
      interval = setInterval(() => scroll(speed * DRAG_SCROLL.intervalMs / 1000), DRAG_SCROLL.intervalMs)
    }
  }

  onBeforeUnmount(() => setSpeed(0))

  return setSpeed
}

// geometry
/**
 * @typedef {{ top: number, bottom: number }} VerticalBounds
 * @typedef {VerticalBounds & { left: number, right: number }} Bounds
 */

/**
 * @param {Bounds} bounds
 * @param {number} x
 * @param {number} y
 * @returns {Bounds}
 */
function translateBounds(bounds, x, y) {
  return { left: bounds.left + x, right: bounds.right + x, top: bounds.top + y, bottom: bounds.bottom + y }
}

/**
 * @param {Bounds} first
 * @param {Bounds} second
 * @returns {boolean}
 */
function boundsOverlap(first, second) {
  return first.left < second.right && first.right > second.left &&
    first.top < second.bottom && first.bottom > second.top
}

/**
 * @param {VerticalBounds} dragged
 * @param {VerticalBounds} container
 * @param {number} pointerY
 * @param {number} viewportHeight
 * @param {{ edgeRatio: number, fastEdgeRatio?: number, viewportEdgeSize: number, slowSpeed: number, fastSpeed: number }} options
 * @returns {number}
 */
export function getVerticalScrollSpeed(dragged, container, pointerY, viewportHeight, { edgeRatio, fastEdgeRatio = 0, viewportEdgeSize, slowSpeed, fastSpeed }) {
  const topGap = dragged.top - container.top
  const bottomGap = container.bottom - dragged.bottom
  const height = container.bottom - container.top
  const edgeZone = height * edgeRatio
  const gap = Math.min(topGap, bottomGap)

  if (gap >= edgeZone) { return 0 }

  const towardTop = topGap < bottomGap
  const fastGap = height * fastEdgeRatio - (dragged.bottom - dragged.top) / 2
  const viewportGap = (towardTop ? pointerY : viewportHeight - pointerY) - viewportEdgeSize
  const distanceToFast = Math.min(gap - fastGap, viewportGap)
  const progress = Math.min(1, 1 - distanceToFast / (edgeZone - fastGap))
  const speed = slowSpeed + progress * (fastSpeed - slowSpeed)

  return towardTop ? -speed : speed
}

/**
 * @param {VerticalBounds} dragged
 * @param {VerticalBounds} target
 * @param {1 | -1} direction
 * @returns {boolean}
 */
function hasCrossedVerticalMidpoint(dragged, target, direction) {
  const midpoint = (target.top + target.bottom) / 2
  return direction > 0 ? dragged.bottom >= midpoint : dragged.top <= midpoint
}

// Watch sidebar drag handling
/**
 * @template {{ playlistItemId: string }} T
 * @param {object} options
 * @param {import('vue').Ref<T[]>} options.items
 * @param {import('vue').Ref<HTMLElement | null>} options.listRef where rows are direct children of the list container and have .playlistItem + data-index
 * @param {import('vue').Ref<HTMLElement | null>} options.contentRef
 * @param {() => DOMRect} options.getPanelBounds
 * @param {import('vue').ComputedRef<boolean>} options.canReorder
 * @param {(items: T[], item: T, position: number) => void} options.onMove position is one-based
 * @param {(dragging: boolean) => void} options.onDraggingChange
 * @returns {{
 *   draggedItem: import('vue').ShallowRef<T | null>,
 *   dragImageReady: import('vue').Ref<boolean>,
 *   dragOutside: import('vue').Ref<boolean>,
 *   startDrag: (event: DragEvent, item: T, thumbnailBounds?: DOMRect | null) => void,
 *   cancelDrag: () => void
 * }}
 */
export function usePlaylistDrag({ items, listRef, contentRef, getPanelBounds, canReorder, onMove, onDraggingChange }) {
  const { draggedItem, draggedIndex, startReorder, previewReorder, finishReorder, cancelReorder } = usePlaylistReorder(items)
  const dragImageReady = ref(false)
  const dragOutside = ref(false)
  let thumbnailPointerOffsets = null
  let rowPointerOffsets = null
  let dragPointerY = 0
  let dragPointerInViewport = false
  let dragScrollSpeed = 0
  const setDragScrollSpeed = useDragScroll(scrollDuringDrag)
  let previousScrollHeight = null

  function startDrag(event, item, thumbnailBounds) {
    if (!canReorder.value) {
      event.preventDefault()
      return
    }

    const bounds = event.currentTarget.getBoundingClientRect()
    const thumbnail = thumbnailBounds ?? bounds
    thumbnailPointerOffsets = translateBounds(thumbnail, -event.clientX, -event.clientY)
    rowPointerOffsets = translateBounds(bounds, -event.clientX, -event.clientY)
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', item.playlistItemId)
    event.dataTransfer.setDragImage(event.currentTarget, -rowPointerOffsets.left, -rowPointerOffsets.top)

    startReorder(item)
    dragPointerInViewport = true
    onDraggingChange(true)

    document.addEventListener('drag', updateDragScroll, true)
    // a live reorder can change the target before the next dragover
    document.addEventListener('dragenter', enterViewport, true)
    document.addEventListener('dragleave', leaveViewport, true)
    document.addEventListener('dragover', updateDragScroll, true)
    document.addEventListener('drop', dropDrag, true)
    document.addEventListener('dragend', cancelDrag, true)

    requestAnimationFrame(() => {
      if (draggedItem.value === item) { dragImageReady.value = true }
    })
  }

  function moveDraggedItem(targetIndex, bounds, pointerY) {
    const sourceIndex = draggedIndex.value
    if (sourceIndex === targetIndex) { return }

    const draggedBounds = translateBounds(rowPointerOffsets, 0, pointerY)
    if (!hasCrossedVerticalMidpoint(draggedBounds, bounds, sourceIndex < targetIndex ? 1 : -1)) { return }

    previewReorder(targetIndex)
  }

  function updateDragScroll(event) {
    if (!draggedItem.value || !dragPointerInViewport) { return }

    dragPointerY = event.clientY
    const list = listRef.value
    const dragoverInsideList = event.type === 'dragover' && list.contains(event.target)
    if (event.type === 'dragover') { acceptDrop(event) }

    const bounds = list.getBoundingClientRect()
    const viewportHeight = window.innerHeight
    const visibleBounds = {
      left: bounds.left,
      right: bounds.right,
      top: Math.max(0, bounds.top),
      bottom: Math.min(viewportHeight, bounds.bottom)
    }

    const thumbnailBounds = translateBounds(thumbnailPointerOffsets, event.clientX, event.clientY)
    const draggedBounds = translateBounds(rowPointerOffsets, event.clientX, event.clientY)
    dragOutside.value = !boundsOverlap(thumbnailBounds, visibleBounds)
    dragScrollSpeed = getVerticalScrollSpeed(draggedBounds, visibleBounds, dragPointerY, viewportHeight, DRAG_SCROLL)

    if (dragScrollSpeed !== -DRAG_SCROLL.fastSpeed) { previousScrollHeight = null }

    setDragScrollSpeed(dragScrollSpeed)

    if (Math.abs(dragScrollSpeed) === DRAG_SCROLL.fastSpeed) { return }

    if (dragoverInsideList && event.target instanceof Element) {
      const targetRow = event.target.closest('.playlistItem')
      if (targetRow) {
        moveDraggedItem(Number(targetRow.dataset.index), targetRow.getBoundingClientRect(), event.clientY)
      }
    }

    const pointerOutsideHorizontally = event.clientX < bounds.left || event.clientX > bounds.right
    if (pointerOutsideHorizontally && !dragoverInsideList && !dragOutside.value) {
      const source = list.children[draggedIndex.value].getBoundingClientRect()
      previewAdjacentDrag(Math.sign(draggedBounds.top - source.top))
    }
  }

  function scrollDuringDrag(offset) {
    const list = listRef.value
    if (dragScrollSpeed === -DRAG_SCROLL.fastSpeed) {
      // compensate for rows expanding above the viewport as they load
      const scrollHeight = list.scrollHeight
      if (previousScrollHeight !== null) { offset += Math.max(0, scrollHeight - previousScrollHeight) }
      previousScrollHeight = scrollHeight
    }
    list.scrollTop += offset

    if (dragOutside.value || Math.abs(dragScrollSpeed) === DRAG_SCROLL.fastSpeed) { return }
    previewAdjacentDrag(Math.sign(dragScrollSpeed))
  }

  function previewAdjacentDrag(direction) {
    const targetIndex = draggedIndex.value + direction
    if (targetIndex >= 0 && targetIndex < items.value.length) {
      moveDraggedItem(targetIndex, listRef.value.children[targetIndex].getBoundingClientRect(), dragPointerY)
    }
  }

  function stopDragScroll() {
    setDragScrollSpeed(0)
    dragScrollSpeed = 0
    previousScrollHeight = null
  }

  function enterViewport(event) {
    acceptDrop(event)

    if (dragPointerInViewport) { return }

    dragPointerInViewport = true
    updateDragScroll(event)
  }

  function leaveViewport(event) {
    if (event.relatedTarget) { return }

    dragPointerInViewport = false
    stopDragScroll()
  }

  function acceptDrop(event) {
    if (!draggedItem.value || !isInsidePlaylistDropArea(event)) { return }

    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
  }

  function dropDrag(event) {
    if (!draggedItem.value || !isInsidePlaylistDropArea(event)) { return }

    event.preventDefault()
    finishDrag()
  }

  function finishDrag() {
    const item = draggedItem.value
    const position = draggedIndex.value + 1
    const reordered = finishReorder()
    endDrag()

    if (reordered) {
      onMove(reordered, item, position)
    }
  }

  function cancelDrag() {
    if (!draggedItem.value) { return }

    cancelReorder()
    endDrag()
  }

  function isInsidePlaylistDropArea(event) {
    const list = listRef.value
    if (!list) { return false }
    if (list.contains(event.target)) { return true }

    const bounds = list.getBoundingClientRect()
    const pointerInsideList = event.clientX >= bounds.left && event.clientX <= bounds.right &&
      event.clientY >= bounds.top && event.clientY <= bounds.bottom

    if (pointerInsideList) { return true }

    if (event.clientX < bounds.left || event.clientX > bounds.right) { return false }

    const rowHeight = rowPointerOffsets.bottom - rowPointerOffsets.top
    const contentBounds = contentRef.value.getBoundingClientRect()
    const panelBounds = getPanelBounds()
    const topGap = { top: Math.max(bounds.top - rowHeight, contentBounds.top), bottom: bounds.top }
    const bottomGap = { top: bounds.bottom, bottom: Math.min(bounds.bottom + rowHeight, panelBounds.bottom) }
    const pointerInTopGap = draggedIndex.value === 0 && event.clientY < topGap.bottom && event.clientY >= topGap.top
    const pointerInBottomGap = draggedIndex.value === items.value.length - 1 && event.clientY > bottomGap.top && event.clientY <= bottomGap.bottom

    return pointerInTopGap || pointerInBottomGap
  }

  function endDrag() {
    document.removeEventListener('drag', updateDragScroll, true)
    document.removeEventListener('dragenter', enterViewport, true)
    document.removeEventListener('dragleave', leaveViewport, true)
    document.removeEventListener('dragover', updateDragScroll, true)
    document.removeEventListener('drop', dropDrag, true)
    document.removeEventListener('dragend', cancelDrag, true)
    stopDragScroll()

    dragImageReady.value = false
    dragOutside.value = false
    thumbnailPointerOffsets = null
    rowPointerOffsets = null

    onDraggingChange(false)
  }

  onBeforeUnmount(cancelDrag)

  return {
    draggedItem,
    dragImageReady,
    dragOutside,
    startDrag,
    cancelDrag
  }
}
