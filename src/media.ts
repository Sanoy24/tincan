/** Camera and microphone, or just the microphone when there is no camera. */
export async function openCamera(): Promise<MediaStream> {
  const audio = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
  try {
    return await navigator.mediaDevices.getUserMedia({ audio, video: { width: 1280, height: 720 } });
  } catch (error) {
    if (error instanceof DOMException && error.name === "NotAllowedError") throw error;
    return navigator.mediaDevices.getUserMedia({ audio });
  }
}

export function mediaError(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError")
    return "Tincan needs your microphone and camera. Allow them in the address bar, then try again.";
  if (name === "NotFoundError") return "No microphone found. Plug one in, then try again.";
  if (name === "NotReadableError") return "Another app is using your microphone. Close it, then try again.";
  return "Could not open your microphone.";
}
