import { createContext, useContext } from 'react'

export interface HintsContextValue {
  hintsEnabled: boolean
  toggleHints: () => void
  setHintsEnabled: (enabled: boolean) => void
}

export const HintsContext = createContext<HintsContextValue>({
  hintsEnabled: false,
  toggleHints: () => {},
  setHintsEnabled: () => {},
})

export function useHints(): HintsContextValue {
  return useContext(HintsContext)
}
