"use client"

/**
 * Where floating things (tooltips, popovers, menus, selects, dialogs) are put in the page.
 *
 * By default Radix portals them to `document.body`. A part of the app with its own theme (the video
 * editor sets its colours on its root element) gives a container inside itself here, so what floats
 * takes the same colours and stays inside that part.
 */
import * as React from "react"

const PortalContainerContext = React.createContext<HTMLElement | null>(null)

export const PortalContainerProvider = PortalContainerContext.Provider

/** The container to portal into, or `undefined` for the document's body. */
export function usePortalContainer(): HTMLElement | undefined {
  return React.useContext(PortalContainerContext) ?? undefined
}
