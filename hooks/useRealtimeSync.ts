import { useEffect, useRef, startTransition } from 'react'
import { supabase } from '@/lib/supabase'

/**
 * Silently refreshes data when Supabase Realtime fires a postgres_changes event.
 * Uses refs to avoid tearing down channels on re-renders, debounces bursts (2.5s),
 * and prevents overlapping background fetches.
 */
export function useRealtimeSync(
  load: (isBackground?: boolean) => Promise<void> | void,
  channelName: string,
  tables?: string[],
) {
  const loadRef = useRef(load)
  loadRef.current = load

  const inFlightRef = useRef(false)
  const pendingRef = useRef(false)
  const tablesKey = JSON.stringify(tables || [])

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null
    let cancelled = false

    const runRefresh = async () => {
      if (cancelled) return
      if (inFlightRef.current) {
        pendingRef.current = true
        return
      }
      inFlightRef.current = true
      try {
        await loadRef.current(true)
      } finally {
        inFlightRef.current = false
        if (pendingRef.current && !cancelled) {
          pendingRef.current = false
          timer = setTimeout(() => {
            if (!cancelled && (typeof document === 'undefined' || !document.hidden)) {
              startTransition(() => { void runRefresh() })
            }
          }, 1200)
        }
      }
    }

    const trigger = () => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        if (typeof document !== 'undefined' && document.hidden) return
        startTransition(() => { void runRefresh() })
      }, 2500)
    }

    let channel = supabase.channel(channelName)

    if (tables && tables.length > 0) {
      tables.forEach(table => {
        channel = channel.on(
          'postgres_changes',
          { event: '*', schema: 'public', table },
          trigger,
        )
      })
      channel.subscribe()
    }

    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
      if (tables && tables.length > 0) {
        supabase.removeChannel(channel)
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channelName, tablesKey])
}
