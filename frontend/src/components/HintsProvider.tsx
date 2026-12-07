import { useCallback, useMemo, useState } from 'react'
import { HintsContext } from '../hooks/hintsContext'

export function HintsProvider({ children }: { children: React.ReactNode }) {
  const [hintsEnabled, setHintsEnabled] = useState<boolean>(false)

  const toggleHints = useCallback(() => {
    setHintsEnabled((prev) => !prev)
  }, [])

  const value = useMemo(
    () => ({
      hintsEnabled,
      toggleHints,
      setHintsEnabled,
    }),
    [hintsEnabled, toggleHints],
  )

  return <HintsContext.Provider value={value}>{children}</HintsContext.Provider>
}
