// Native confirm() uses Chromium's startup language even after a live switch.
export function ask(message: string): Promise<boolean> {
  const dialog = document.getElementById("confirmation") as HTMLDialogElement
  document.getElementById("question")!.textContent = message
  dialog.returnValue = "cancel"
  dialog.showModal()
  return new Promise(resolve => {
    dialog.addEventListener("close", () => resolve(dialog.returnValue === "continue"), { once:true })
  })
}
