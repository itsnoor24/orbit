import layout from './gardenLayout.json'
import type { Archetype } from './characterAssets'
import type { Cluster } from './spawnSlots'
import type { PropCluster } from './propClusters'

type BakedCluster = Omit<Cluster, 'props'> & {
  model: PropCluster['model']
  props: Omit<PropCluster, 'model'>[]
}

// The build generator validates the slot identifiers and serializes the solver's tuples.
const baked = layout as unknown as BakedCluster[]
export const gardenClusters: ReadonlyMap<Archetype, Cluster> = new Map(baked.map(({ model, props, ...cluster }) => [
  cluster.id,
  { ...cluster, props: props.map((prop) => ({ ...prop, model })) },
]))
