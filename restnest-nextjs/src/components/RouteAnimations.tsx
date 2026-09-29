'use client'

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'

type SplitInstance = {
  revert?: () => void
}

function parseDelayMs(value: string) {
  const numeric = parseFloat(value || '0')
  return Number.isFinite(numeric) ? numeric * 1000 : 0
}

function shouldSkipAnimation(element: HTMLElement) {
  return Boolean(
    element.classList.contains('pre-visible') ||
    element.classList.contains('management-heading') ||
    element.closest('.property-gallery') ||
    element.closest('#mobile-menu')
  )
}

type NavigatorConnection = {
  saveData?: boolean
  effectiveType?: string
}

function shouldUseMinimalAnimationMode(pathname: string) {
  if (typeof window === 'undefined') return true
  if (pathname.startsWith('/properties')) return true
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true
  if (window.matchMedia('(max-width: 1023px)').matches) return true

  const navigatorWithHints = navigator as Navigator & {
    connection?: NavigatorConnection
    deviceMemory?: number
  }

  const connection = navigatorWithHints.connection
  if (connection?.saveData) return true
  if (connection?.effectiveType && connection.effectiveType !== '4g') return true
  if (typeof navigatorWithHints.deviceMemory === 'number' && navigatorWithHints.deviceMemory <= 4) return true
  if (typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency <= 4) return true

  return false
}

export default function RouteAnimations() {
  const pathname = usePathname()

  useEffect(() => {
    const cleanupFns: Array<() => void> = []
    const timers: number[] = []
    const splitInstances: SplitInstance[] = []
    let intersectionObserver: IntersectionObserver | null = null

    const runAnimations = async () => {
      if (shouldUseMinimalAnimationMode(pathname)) {
        document
          .querySelectorAll<HTMLElement>('.fadeIn, .reveal-text')
          .forEach((element) => element.classList.add('visible'))
        return
      }

      const { default: SplitType } = await import('split-type')

      const anchors = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href^="#"]'))
      anchors.forEach((anchor) => {
        const handler = (e: Event) => {
          e.preventDefault()
          const href = anchor.getAttribute('href')
          if (!href) return
          const target = document.querySelector<HTMLElement>(href)
          if (!target) return

          window.scrollTo({
            top: target.offsetTop - 100,
            behavior: 'smooth',
          })
        }

        anchor.addEventListener('click', handler)
        cleanupFns.push(() => anchor.removeEventListener('click', handler))
      })

      const prepareRevealText = () => {
        const revealTextElements = Array.from(document.querySelectorAll<HTMLElement>('.reveal-text'))

        revealTextElements.forEach((element) => {
          if (shouldSkipAnimation(element) || element.querySelector('.word')) {
            return
          }

          try {
            const splitInstance = new SplitType(element, { types: 'chars,words' }) as SplitInstance
            splitInstances.push(splitInstance)
          } catch (error) {
            console.error('Error splitting reveal text:', error)
          }
        })
      }

      const animateElements = () => {
        prepareRevealText()

        const elements = Array.from(document.querySelectorAll<HTMLElement>('.fadeIn, .reveal-text'))

        elements.forEach((element) => {
          if (element.classList.contains('pre-visible')) {
            return
          }

          if (shouldSkipAnimation(element)) {
            return
          }

          const reveal = () => {
            if (!element.isConnected || element.classList.contains('visible')) return

            const delay = parseDelayMs(element.dataset.delay || element.style.transitionDelay)
            const timer = window.setTimeout(() => {
              element.classList.add('visible')
            }, delay + 40)

            timers.push(timer)
          }

          if (intersectionObserver) {
            intersectionObserver.observe(element)
          } else {
            reveal()
          }

          const fallbackTimer = window.setTimeout(() => {
            element.classList.add('visible')
          }, 800)
          timers.push(fallbackTimer)
        })
      }

      intersectionObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            const element = entry.target as HTMLElement
            if (!entry.isIntersecting || element.classList.contains('visible')) return

            const delay = parseDelayMs(element.dataset.delay || element.style.transitionDelay)
            const timer = window.setTimeout(() => {
              element.classList.add('visible')
            }, delay + 40)

            timers.push(timer)
            intersectionObserver?.unobserve(element)
          })
        },
        {
          rootMargin: '0px 0px -10% 0px',
          threshold: 0.1,
        }
      )

      animateElements()
      timers.push(window.setTimeout(animateElements, 250))
    }

    runAnimations().catch((error) => {
      console.error('Error initializing route animations:', error)
    })

    return () => {
      cleanupFns.forEach((cleanup) => cleanup())
      timers.forEach((timer) => window.clearTimeout(timer))
      intersectionObserver?.disconnect()
      splitInstances.forEach((instance) => instance.revert?.())
    }
  }, [pathname])

  return null
}
