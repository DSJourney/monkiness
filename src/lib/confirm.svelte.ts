// One confirmation pop-up for every delete in the app. A view calls `confirmDelete` and
// waits; ConfirmDialog.svelte, mounted once, shows the question and settles the answer.

type Request = { detail: string; settle: (confirmed: boolean) => void }

export const confirmation = $state<{ request: Request | null }>({ request: null })

/** Asks "Are you sure you want to delete this?", saying what will go. Resolves to the answer. */
export function confirmDelete(detail: string): Promise<boolean> {
  return new Promise((resolve) => {
    confirmation.request = {
      detail,
      settle: (confirmed) => {
        confirmation.request = null
        resolve(confirmed)
      },
    }
  })
}
