/**
 * JARVIS AI OS — Onboarding Flow
 * First-launch experience: cinematic boot → name input → API key setup.
 */

import * as State from "./state.js";
import * as Memory from "./memory.js";
import * as Voice from "./voice.js";
import { hasAPIKey } from "./ai/provider.js";

/**
 * Check if onboarding is needed and run it if so.
 * @returns {Promise<boolean>} - true if onboarding was completed
 */
export async function checkAndRun() {
  const userName = await Memory.getSetting("userName");
  const hasKey = hasAPIKey("gemini");

  if (userName && hasKey) {
    // Returning user — load their name
    State.set("userName", userName);
    return false;
  }

  // Show onboarding modal
  await showOnboarding(!userName, !hasKey);
  return true;
}

/**
 * Show the onboarding modal.
 */
async function showOnboarding(needsName, needsKey) {
  const modal = document.getElementById("onboarding-modal");
  if (!modal) return;

  const nameStep = modal.querySelector(".onboarding-name-step");
  const keyStep = modal.querySelector(".onboarding-key-step");
  const completeStep = modal.querySelector(".onboarding-complete-step");

  // Show modal with cinematic entrance
  modal.style.display = "flex";
  await delay(100);
  modal.classList.add("modal-visible");

  // Play boot animation text
  const bootText = modal.querySelector(".onboarding-boot-text");
  if (bootText) {
    const lines = [
      "Initializing neural core...",
      "Loading AI subsystems...",
      "Calibrating voice engine...",
      "Establishing memory links...",
      "System ready.",
    ];
    for (const line of lines) {
      const span = document.createElement("div");
      span.className = "boot-line";
      span.textContent = `> ${line}`;
      bootText.appendChild(span);
      await delay(400);
    }
    await delay(600);
    bootText.style.display = "none";
  }

  // Speak welcome
  try {
    await Voice.speak("Welcome. I am JARVIS, your personal AI operating system.");
  } catch {
    // Voice may not be ready yet
  }

  // Step 1: Name
  if (needsName && nameStep) {
    nameStep.style.display = "block";
    await delay(300);
    nameStep.classList.add("step-visible");

    try {
      await Voice.speak("What should I call you?");
    } catch {
      // ignore
    }

    await new Promise((resolve) => {
      const input = nameStep.querySelector("#onboarding-name-input");
      const btn = nameStep.querySelector("#onboarding-name-btn");
      if (btn && input) {
        const submit = async () => {
          const name = input.value.trim();
          if (name) {
            State.set("userName", name);
            await Memory.setSetting("userName", name);
            nameStep.classList.remove("step-visible");
            await delay(300);
            nameStep.style.display = "none";
            resolve();
          }
        };
        btn.addEventListener("click", submit);
        input.addEventListener("keydown", (e) => {
          if (e.key === "Enter") submit();
        });
        input.focus();
      } else {
        resolve();
      }
    });
  }

  // Step 2: API Key
  if (needsKey && keyStep) {
    keyStep.style.display = "block";
    await delay(300);
    keyStep.classList.add("step-visible");

    try {
      await Voice.speak("To enable my AI brain, please configure your Gemini API key.");
    } catch {
      // ignore
    }

    await new Promise((resolve) => {
      const input = keyStep.querySelector("#onboarding-key-input");
      const btn = keyStep.querySelector("#onboarding-key-btn");
      const skipBtn = keyStep.querySelector("#onboarding-key-skip");

      const submit = async () => {
        const key = input?.value.trim();
        if (key) {
          const { storeAPIKey } = await import("./ai/provider.js");
          storeAPIKey("gemini", key);
          // Update state so the rest of the system knows the key is set
          State.update("apiKeys", { gemini: true });
        }
        keyStep.classList.remove("step-visible");
        await delay(300);
        keyStep.style.display = "none";
        resolve();
      };

      if (btn) btn.addEventListener("click", submit);
      if (skipBtn) skipBtn.addEventListener("click", async () => {
        keyStep.classList.remove("step-visible");
        await delay(300);
        keyStep.style.display = "none";
        resolve();
      });
      if (input) {
        input.addEventListener("keydown", (e) => {
          if (e.key === "Enter") submit();
        });
        input.focus();
      }
    });
  }

  // Step 3: Complete
  if (completeStep) {
    completeStep.style.display = "block";
    await delay(300);
    completeStep.classList.add("step-visible");

    const userName = State.get("userName") || "Sir";
    const hasGemini = hasAPIKey("gemini");

    const msg = hasGemini
      ? `All systems operational. How can I assist you, ${userName}?`
      : `Welcome, ${userName}. You can configure your API key later in Settings.`;

    try {
      await Voice.speak(msg);
    } catch {
      // ignore
    }

    await delay(2000);
    completeStep.classList.remove("step-visible");
  }

  // Close modal
  modal.classList.remove("modal-visible");
  await delay(500);
  modal.style.display = "none";
}

function delay(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
