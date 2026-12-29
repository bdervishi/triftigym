/** The postal codes of the city of Zürich as a simplified map: rows run from north to south, columns from west to east. Not to scale. */
export const ZURICH_ROWS = 7, ZURICH_COLUMNS = 6;
export const ZURICH: { code: string; name: string; row: number; column: number }[] = ([
  ["8046", "Affoltern", 1, 3], ["8052", "Seebach", 1, 4],
  ["8049", "Höngg", 2, 2], ["8037", "Wipkingen", 2, 3], ["8050", "Oerlikon", 2, 4], ["8051", "Schwamendingen", 2, 5],
  ["8064", "Grünau", 3, 1], ["8048", "Altstetten", 3, 2], ["8005", "Industrie", 3, 3], ["8057", "Milchbuck", 3, 4],
  ["8047", "Albisrieden", 4, 2], ["8004", "Aussersihl", 4, 3], ["8006", "Oberstrass", 4, 4], ["8044", "Fluntern", 4, 5],
  ["8055", "Friesenberg", 5, 1], ["8003", "Wiedikon", 5, 2], ["8001", "Altstadt", 5, 4], ["8032", "Hottingen", 5, 5], ["8053", "Witikon", 5, 6],
  ["8045", "Binz", 5, 3], ["8002", "Enge", 6, 3], ["8008", "Seefeld", 6, 5],
  ["8041", "Leimbach", 7, 2], ["8038", "Wollishofen", 7, 3],
] as [string, string, number, number][]).map(([code, name, row, column]) => ({ code, name, row, column }));
export const ZURICH_LAKE = { row: 6, column: 4, rows: 2 };
