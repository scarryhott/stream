(function () {
  const form = document.getElementById("join-form");
  const direction = document.getElementById("join-direction");
  const channel = document.getElementById("join-channel");
  const prospect = document.getElementById("join-prospect");
  const contact = document.getElementById("join-contact");
  const summary = document.getElementById("join-summary");
  const budget = document.getElementById("join-budget");
  const objection = document.getElementById("join-objection");
  const repOptIn = document.getElementById("join-rep-optin");
  const submitBtn = document.getElementById("btn-join-submit");
  const confirmation = document.getElementById("join-confirmation");
  const liveCount = document.getElementById("live-intake-count");
  const toastEl = document.getElementById("toast");

  let toastTimer = null;
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2800);
  }

  async function refreshCount() {
    try {
      const res = await fetch("/api/real-sales");
      if (!res.ok) return;
      const data = await res.json();
      const n = data?.counts?.contractRequests ?? 0;
      const s = data?.counts?.realSettlements ?? 0;
      liveCount.textContent = `${n} real request${n === 1 ? "" : "s"} · ${s} settled`;
    } catch {
      // Ignore quietly
    }
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    submitBtn.disabled = true;
    try {
      const res = await fetch("/api/real-sales/intake", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          direction: direction.value,
          channel: channel.value,
          prospect: prospect.value.trim(),
          contact: contact.value.trim(),
          summary: summary.value.trim(),
          budgetUsdc: budget.value ? Number(budget.value) : null,
          objection: objection.value.trim(),
          wantsReputationPathing: repOptIn.checked
        })
      });
      const raw = await res.text();
      const data = raw ? JSON.parse(raw) : {};
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);

      confirmation.style.display = "block";
      confirmation.innerHTML = `<strong>Contract request recorded in the live stream.</strong><br/>Reference ID: <code>${data.event.id}</code> · Frame <code>#${data.frame.seq}</code> · Hash <code>${data.event.eventHash.slice(0, 14)}…</code><br/>We will follow up directly via <strong>${data.event.contact}</strong> to finalize terms and settlement.`;
      form.reset();
      repOptIn.checked = true;
      await refreshCount();
      showToast("Contract request submitted to live stream");
    } catch (err) {
      showToast(err.message);
    } finally {
      submitBtn.disabled = false;
    }
  });

  refreshCount();
})();
