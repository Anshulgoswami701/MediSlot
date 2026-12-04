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
        card.innerHTML = `<span>${label}</span><strong>${report.totals[key] || 0}</strong>`;
        summary.append(card);
      });
      doctorReport.replaceChildren();
      if (!report.by_doctor.length) {
        const row = document.createElement("tr");
        row.innerHTML = '<td colspan="6">No appointment activity in this period.</td>';
        doctorReport.append(row);
      } else {
        report.by_doctor.forEach((item) => {
          const row = document.createElement("tr");
          row.innerHTML = `<td>${item.doctor_name}</td><td>${item.total}</td><td>${item.booked}</td><td>${item.completed}</td><td>${item.cancelled}</td><td>${item.no_show}</td>`;
          doctorReport.append(row);
        });
      }
    } catch (error) {
      showNotice(notice, error.message, true);
    }
  }

  loadReport();
});
