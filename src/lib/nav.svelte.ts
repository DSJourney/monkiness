// The view on screen. Shared so that one view can send the user to another: the panel of
// an application opens the mock interviews with that application already chosen.

export const VIEWS = ['tracker', 'cvs', 'skills', 'interviews', 'settings'] as const

export const nav = $state<{
  view: (typeof VIEWS)[number]
  /** The application to practise for, until the mock interviews have taken it up. */
  practise: number | null
}>({ view: 'tracker', practise: null })

export function practise(applicationId: number) {
  nav.practise = applicationId
  nav.view = 'interviews'
}
