'use client'

import dynamic from 'next/dynamic'

const RouteAnimationsMount = dynamic(() => import('@/components/RouteAnimationsMount'), {
  loading: () => null,
})

const DiscountPopup = dynamic(() => import('@/components/DiscountPopup'), {
  loading: () => null,
})

export default function GlobalEnhancements({
  showDiscountPopup,
}: {
  showDiscountPopup: boolean
}) {
  return (
    <>
      <RouteAnimationsMount />
      {showDiscountPopup ? <DiscountPopup /> : null}
    </>
  )
}
