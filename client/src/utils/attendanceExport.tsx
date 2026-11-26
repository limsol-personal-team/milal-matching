type NamedPerson = { id: string; first_name: string; last_name: string };

// What the export needs from a match row (GET /records or /records/attendance)
export interface AttendanceRow {
  match_date: string;
  milal_friend: NamedPerson | null;
  volunteer?: NamedPerson | null;
}

// Group match records into { 'YYYY-MM-DD': ['First Last', ...] }, names sorted by first then last name
export const groupAttendanceByDate = (matches: AttendanceRow[]): Map<string, string[]> => {
  const friendsByDate = new Map<string, Map<string, { first_name: string; last_name: string }>>();

  matches.forEach((match) => {
    if (!match.milal_friend || !match.match_date) return;
    if (!friendsByDate.has(match.match_date)) {
      friendsByDate.set(match.match_date, new Map());
    }
    // A friend matched with several volunteers still counts once per day
    friendsByDate.get(match.match_date)?.set(match.milal_friend.id, match.milal_friend);
  });

  const sortedDates = Array.from(friendsByDate.keys()).sort();
  return new Map(
    sortedDates.map((date) => {
      const names = Array.from(friendsByDate.get(date)!.values())
        .sort((a, b) => {
          const firstNameComparison = a.first_name.localeCompare(b.first_name);
          return firstNameComparison !== 0 ? firstNameComparison : a.last_name.localeCompare(b.last_name);
        })
        .map((friend) => `${friend.first_name} ${friend.last_name}`);
      return [date, names];
    })
  );
};

// Build an .xlsx with one column per date (header row = real Excel dates) and attendees listed underneath
export const exportAttendanceXlsx = async (matches: AttendanceRow[], fileName: string) => {
  // Loaded on demand so exceljs stays out of the main bundle
  const ExcelJS = (await import('exceljs')).default;
  const attendance = groupAttendanceByDate(matches);

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Attendance', { views: [{ state: 'frozen', ySplit: 1 }] });

  Array.from(attendance.entries()).forEach(([date, names], index) => {
    const column = sheet.getColumn(index + 1);
    const [year, month, day] = date.split('-').map(Number);

    // Use UTC midnight so the stored Excel date doesn't shift with the browser's timezone
    const header = sheet.getCell(1, index + 1);
    header.value = new Date(Date.UTC(year, month - 1, day));
    header.numFmt = 'm/d/yyyy';
    header.font = { bold: true };
    header.alignment = { horizontal: 'left' };

    names.forEach((name, row) => {
      sheet.getCell(row + 2, index + 1).value = name;
    });
    column.width = Math.max(12, ...names.map((name) => name.length + 2));
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
};
