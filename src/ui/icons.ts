import camera from "lucide-static/icons/video.svg?raw";
import cameraOff from "lucide-static/icons/video-off.svg?raw";
import leave from "lucide-static/icons/phone-off.svg?raw";
import mic from "lucide-static/icons/mic.svg?raw";
import micOff from "lucide-static/icons/mic-off.svg?raw";
import transcript from "lucide-static/icons/text.svg?raw";

const icons = { camera, cameraOff, leave, mic, micOff, transcript };

export function setIcon(button: HTMLButtonElement, icon: keyof typeof icons, label: string): void {
  button.innerHTML = icons[icon];
  button.querySelector("svg")?.setAttribute("aria-hidden", "true");
  button.ariaLabel = label;
  button.title = label;
}
