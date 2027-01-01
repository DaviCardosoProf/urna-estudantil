// Intervalo do aparelho vinculado. O ensaio usa a mesma frequência do cliente.
export const terminalPollMs = 1500;
export const canSubmit = (available: boolean, offline: boolean, waiting = false) =>
  available && !offline && !waiting;
