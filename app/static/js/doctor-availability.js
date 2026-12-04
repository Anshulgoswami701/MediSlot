document.addEventListener("DOMContentLoaded", () => {
  const page = document.querySelector("[data-availability-editor]");
  if (!page) return;

  const doctorId = page.dataset.doctorId;
  const weeklyHours = page.querySelector("[data-weekly-hours]");
  const unavailableList = page.querySelector("[data-unavailable-list]");
  const unavailableForm = page.querySelector("[data-unavailable-form]");
  const notice = page.querySelector("[data-availability-notice]");
  const saveButton = page.querySelector("[data-save-schedule]");
  const weekdayNames = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  let unavailableDates = [];

  function makeTimeInput(name, labelText, value) {
    const label = document.createElement("label");
    label.className = "time-field";
    const text = document.createElement("span");
    text.textContent = labelText;
    const input = document.createElement("input");
    input.className = "input-control";
    input.type = "time";
    input.name = name;
    input.value = value || "";
    label.append(text, input);
    return { label, input };
  }

  function renderWeek(existingHours) {
    weeklyHours.replaceChildren();
    weekdayNames.forEach((weekdayName, weekday) => {
      const current = existingHours.find((window) => window.weekday === weekday && window.is_available);
      const row = document.createElement("fieldset");
      row.className = "availability-row";
      const legend = document.createElement("legend");
      legend.textContent = weekdayName;
      const enabledLabel = document.createElement("label");
      enabledLabel.className = "availability-toggle";
      const enabled = document.createElement("input");
      enabled.type = "checkbox";
      enabled.name = "is_open";
      enabled.dataset.weekday = String(weekday);
      enabled.checked = Boolean(current);
      const enabledText = document.createElement("span");
      enabledText.textContent = "Open";
      enabledLabel.append(enabled, enabledText);

      const start = makeTimeInput("start_time", "Opens", current?.start_time || "09:00");
      const end = makeTimeInput("end_time", "Closes", current?.end_time || "17:00");
      const breakStart = makeTimeInput("break_start", "Break starts", current?.break_start || "");
      const breakEnd = makeTimeInput("break_end", "Break ends", current?.break_end || "");
      const inputs = [start, end, breakStart, breakEnd];
      inputs.forEach(({ input }) => {
        input.disabled = !enabled.checked;
      });
      enabled.addEventListener("change", () => {
        inputs.forEach(({ input }) => {
          input.disabled = !enabled.checked;
        });
      });

      row.append(legend, enabledLabel, ...inputs.map(({ label }) => label));
      weeklyHours.append(row);
    });
  }

  function renderUnavailableDates() {
    unavailableList.replaceChildren();
    if (!unavailableDates.length) {
      const empty = document.createElement("li");
      empty.className = "empty-state";
      empty.textContent = "No unavailable dates added.";
      unavailableList.append(empty);
      return;
    }

    unavailableDates.forEach((item, index) => {
      const row = document.createElement("li");
      const label = document.createElement("span");
      label.textContent = item.reason ? `${item.date} · ${item.reason}` : item.date;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "text-button";
      remove.textContent = "Remove";
      remove.addEventListener("click", () => {
        unavailableDates.splice(index, 1);
        renderUnavailableDates();
      });
      row.append(label, remove);
      unavailableList.append(row);
    });
  }

  async function loadSchedule() {
    const result = await requestJson(`/api/v1/admin/doctors/${doctorId}/availability`);
    renderWeek(result.weekly_hours);
    unavailableDates = result.unavailable_dates;
    renderUnavailableDates();
  }

  unavailableForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const formData = new FormData(unavailableForm);
    unavailableDates.push({
      date: formData.get("date"),
      reason: formData.get("reason").trim() || null,
    });
    unavailableForm.reset();
    renderUnavailableDates();
  });

  saveButton.addEventListener("click", async () => {
    showNotice(notice, "");
    const windows = Array.from(weeklyHours.querySelectorAll(".availability-row"))
      .filter((row) => row.querySelector('[name="is_open"]').checked)
      .map((row) => ({
        weekday: Number(row.querySelector('[name="is_open"]').dataset.weekday),
        start_time: row.querySelector('[name="start_time"]').value,
        end_time: row.querySelector('[name="end_time"]').value,
        break_start: row.querySelector('[name="break_start"]').value || null,
        break_end: row.querySelector('[name="break_end"]').value || null,
      }));

    saveButton.disabled = true;
    try {
      const result = await requestJson(`/api/v1/admin/doctors/${doctorId}/availability`, {
        method: "PUT",
        body: { weekly_hours: windows, unavailable_dates: unavailableDates },
      });
      showNotice(
        notice,
        `Schedule saved: ${result.weekly_hours} working windows and ${result.unavailable_dates} unavailable dates.`,
      );
      await loadSchedule();
    } catch (error) {
      showNotice(notice, error.message, true);
    } finally {
      saveButton.disabled = false;
    }
  });

  loadSchedule().catch((error) => showNotice(notice, error.message, true));
});
