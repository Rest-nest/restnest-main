'use client'

import { useEffect, useState } from 'react'

interface ClientOnlyMapProps {
  children: React.ReactNode
}

export default function ClientOnlyMap({ children }: ClientOnlyMapProps) {
  const [hasMounted, setHasMounted] = useState(false)

  useEffect(() => {
    setHasMounted(true)
  }, [])

  if (!hasMounted) {
    return null
  }

  return <>{children}</>
}
