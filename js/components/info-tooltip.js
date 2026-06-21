import glossaryData from "../../glossary.json";

let openTooltipWrapper = null;

function closeTooltip(trigger) {
  const tooltip = trigger.closest(".info-tooltip");
  if (!tooltip) return;

  tooltip.classList.remove("open");
  trigger.setAttribute("aria-expanded", "false");
  if (openTooltipWrapper === tooltip) {
    openTooltipWrapper = null;
  }
}

function openTooltip(trigger) {
  const tooltip = trigger.closest(".info-tooltip");
  if (!tooltip) return;

  // Close any other open tooltip
  if (openTooltipWrapper && openTooltipWrapper !== tooltip) {
    const otherTrigger = openTooltipWrapper.querySelector(".info-tooltip-trigger");
    if (otherTrigger) {
      closeTooltip(otherTrigger);
    }
  }

  tooltip.classList.add("open");
  trigger.setAttribute("aria-expanded", "true");
  openTooltipWrapper = tooltip;
}

export function createInfoTooltip(termKey) {
  const definition = glossaryData[termKey];
  if (!definition) {
    return null;
  }

  const wrapper = document.createElement("span");
  wrapper.className = "info-tooltip";

  const button = document.createElement("button");
  button.type = "button";
  button.className = "info-tooltip-trigger";
  button.setAttribute("aria-label", `Learn more about ${termKey}`);
  button.setAttribute("aria-expanded", "false");
  button.innerHTML = `<img src="/benny-icon.svg" alt="" class="benny-icon" width="20" height="20">`;

  const panel = document.createElement("div");
  panel.className = "info-tooltip-panel";
  panel.textContent = definition;

  button.addEventListener("click", (event) => {
    event.stopPropagation();
    const isOpen = wrapper.classList.contains("open");
    if (isOpen) {
      closeTooltip(button);
    } else {
      openTooltip(button);
    }
  });

  document.addEventListener("click", (event) => {
    if (openTooltipWrapper && !openTooltipWrapper.contains(event.target)) {
      const trigger = openTooltipWrapper.querySelector(".info-tooltip-trigger");
      if (trigger) {
        closeTooltip(trigger);
      }
    }
  });

  wrapper.append(button, panel);
  return wrapper;
}
