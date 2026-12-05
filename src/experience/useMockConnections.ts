import { useEffect, useReducer, useRef } from 'react'

export type ConnectionStatus = 'new' | 'awaiting' | 'connected'
type Acknowledgement = { from: string; to: string }
type ConnectionGraph = ReadonlyMap<string, ReadonlySet<string>>

function pairKey(first: string, second: string) {
  return JSON.stringify([first, second].sort())
}

/** The same event can be dispatched locally or received later from the social graph. */
export function acknowledgeMet(graph: ConnectionGraph, { from, to }: Acknowledgement): ConnectionGraph {
  if (from === to) return graph
  const key = pairKey(from, to)
  const acknowledgements = graph.get(key)
  if (acknowledgements?.has(from)) return graph
  return new Map(graph).set(key, new Set(acknowledgements).add(from))
}

export function connectionStatus(graph: ConnectionGraph, local: string, peer: string): ConnectionStatus {
  const acknowledgements = graph.get(pairKey(local, peer))
  if (!acknowledgements?.has(local)) return 'new'
  return acknowledgements.has(peer) ? 'connected' : 'awaiting'
}

export function useMockConnections(local: string) {
  const [graph, dispatch] = useReducer(acknowledgeMet, new Map())
  const timers = useRef(new Map<string, number>())

  useEffect(() => {
    const pending = timers.current
    return () => {
      pending.forEach((timer) => window.clearTimeout(timer))
      pending.clear()
    }
  }, [])

  return {
    statusFor: (peer: string) => connectionStatus(graph, local, peer),
    markMet(peer: string) {
      if (local === peer || timers.current.has(peer) || connectionStatus(graph, local, peer) !== 'new') return
      dispatch({ from: local, to: peer })
      const timer = window.setTimeout(() => {
        timers.current.delete(peer)
        dispatch({ from: peer, to: local })
      }, 2400)
      timers.current.set(peer, timer)
    },
  }
}
