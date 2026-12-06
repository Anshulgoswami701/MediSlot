document.addEventListener("DOMContentLoaded", () => {
  const page = document.querySelector("[data-admin-dashboard]");
  if (!page) return;

  const summary = page.querySelector("[data-admin-report-summary]");
  const doctorReport = page.querySelector("[data-admin-doctor-report]");
  const notice = page.querySelector("[data-admin-report-notice]");

  function localDate(offsetDays) {
    const date = new Date();
    date.setDate(date.getDate() - offsetDays);
    return [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0"),
    ].join("-");
  }

  function appendTextElement(parent, tagName, className, text) {
    const element = document.createElement(tagName);
    if (className) element.className = className;
    element.textContent = text;
    parent.append(element);
  }

  function appendTableCell(row, text) {
    const cell = document.createElement("td");
    cell.textContent = text;
    row.append(cell);
  }

  async function loadReport() {
    try {
      const params = new URLSearchParams({
        from: localDate(29),
        to: localDate(0),
      });
      const report = await requestJson(`/api/v1/admin/reports/appointments?${params}`);
      const labels = [
        ["total", "Total"],
        ["booked", "Booked"],
        ["completed", "Completed"],
        ["cancelled", "Cancelled"],
        ["no_show", "No-show"],
      ];
      summary.replaceChildren();
      labels.forEach(([key, label]) => {
        const card = document.createElement("article");
        card.className = "report-stat";
        appendTextElement(card, "span", "", label);
        appendTextElement(card, "strong", "", String(report.totals[key] || 0));
        summary.append(card);
      });
      doctorReport.replaceChildren();
      if (!report.by_doctor.length) {
        const row = document.createElement("tr");
        const cell = document.createElement("td");
        cell.colSpan = 6;
        cell.textContent = "No appointment activity in this period.";
        row.append(cell);
        doctorReport.append(row);
      } else {
        report.by_doctor.forEach((item) => {
          const row = document.createElement("tr");
          appendTableCell(row, item.doctor_name);
          appendTableCell(row, item.total);
          appendTableCell(row, item.booked);
          appendTableCell(row, item.completed);
          appendTableCell(row, item.cancelled);
          appendTableCell(row, item.no_show);
          doctorReport.append(row);
        });
      }
    } catch (error) {
      showNotice(notice, error.message, true);
    }
  }

  loadReport();
});
