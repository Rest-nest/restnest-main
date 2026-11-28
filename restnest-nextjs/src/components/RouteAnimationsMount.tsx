'use client'

import { useEffect, useState } from 'react'
import RouteAnimations from '@/components/RouteAnimations'

type IdleCallbackHandle = number
type IdleCallbackDeadline = {
  didTimeout: boolean
  timeRemaining: () => number
}

type WindowWithIdleCallback = Window & typeof globalThis & {
  requestIdleCallback?: (callback: (deadline: IdleCallbackDeadline) => void, options?: { timeout: number }) => IdleCallbackHandle
  cancelIdleCallback?: (handle: IdleCallbackHandle) => void
}

export default function RouteAnimationsMount() {
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    const idleWindow = window as WindowWithIdleCallback
    let timer: number | null = null
    let idleHandle: IdleCallbackHandle | null = null

    const mountAnimations = () => {
      if (typeof idleWindow.requestIdleCallback === 'function') {
        idleHandle = idleWindow.requestIdleCallback(() => {
          setMounted(true)
        }, { timeout: 1500 })
        return
      }

      timer = window.setTimeout(() => {
        setMounted(true)
      }, 350)
    }

    if (document.readyState === 'complete') {
      mountAnimations()
    } else {
      window.addEventListener('load', mountAnimations, { once: true })
    }

    return () => {
      window.removeEventListener('load', mountAnimations)

      if (timer) {
        window.clearTimeout(timer)
      }

      if (idleHandle !== null && typeof idleWindow.cancelIdleCallback === 'function') {
        idleWindow.cancelIdleCallback(idleHandle)
      }
    }
  }, [])

  if (!mounted) {
    return null
  }

  return <RouteAnimations />
}
