// Hands added items to `onFlush` once per animation frame, in the order
// they were added. `flush` delivers anything still waiting right away.
export const createFrameBatcher = <Item>({
  onFlush,
}: {
  onFlush: (items: Item[]) => void
}) => {
  const batch: { frameId: number | null; items: Item[] } = {
    frameId: null,
    items: [],
  }

  const flush = () => {
    if (batch.frameId !== null) {
      cancelAnimationFrame(batch.frameId)
      batch.frameId = null
    }

    if (batch.items.length > 0) {
      const { items } = batch
      batch.items = []
      onFlush(items)
    }
  }

  const add = (item: Item) => {
    // A private buffer, emptied every frame. `push` keeps a burst of
    // thousands of lines linear; `concat` would copy it once per line.
    batch.items.push(item)

    if (batch.frameId === null) {
      batch.frameId = requestAnimationFrame(flush)
    }
  }

  return { add, flush }
}
