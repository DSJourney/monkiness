// The view on screen. Shared so that one view can send the user to another: the panel of
// an application opens the mock interviews with that application already chosen.

export const VIEWS = ['tracker', 'cvs', 'skills', 'interviews', 'settings'] as const

export const nav = $state<{
  view: (typeof VIEWS)[number]
  /** The application to practise for, until the mock interviews have taken it up. */
  practise: number | null
}>({ view: 'tracker', practise: null })

// Set by a view that holds something unsaved. It says why, on screen, when it refuses.
let mayLeave: (() => boolean) | null = null

/** Asks `check` before the user goes to another view, until the returned function is called. */
export function beforeLeaving(check: () => boolean): () => void {
  mayLeave = check
  return () => {
    if (mayLeave === check) mayLeave = null
  }
}

export function go(view: (typeof VIEWS)[number]) {
  if (view !== nav.view && mayLeave && !mayLeave()) return
  nav.view = view
}

export function practise(applicationId: number) {
  nav.practise = applicationId
  go('interviews')
}
