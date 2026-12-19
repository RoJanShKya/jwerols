import { notify } from "@/lib/notify"

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    notify("Couldn't copy", {
      type: "error",
      description: "Select the text and copy it instead.",
    })
    return false
  }
}
