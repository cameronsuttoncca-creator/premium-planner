// The kinds of thing the "+ New" menu (NewMenu.jsx) and the command palette (Search.jsx) can start,
// grouped like the sidebar, each with its one-key shortcut.

import {
  BookIcon,
  CalendarIcon,
  CheckIcon,
  ChecklistIcon,
  FlagIcon,
  DollarIcon,
  HeartPulseIcon,
  NoteIcon,
  PlaneIcon,
  RecipeIcon,
  ReceiptIcon,
  RepeatIcon,
  StarDateIcon,
} from "./Icons";

// Step 122: grouped like the sidebar, with Book, Recipe and Routine added and shorter hints.
export const NEW_GROUPS = [
  {
    title: "Planner",
    items: [
      {
        kind: "task",
        shortcut: "T",
        label: "Task",
        hint: "Something to get done",
        Icon: CheckIcon,
      },
      {
        kind: "note",
        shortcut: "N",
        label: "Note",
        hint: "A quick thought or reminder",
        Icon: NoteIcon,
      },
      {
        kind: "date",
        shortcut: "D",
        label: "Important date",
        hint: "A birthday, renewal or deadline",
        Icon: StarDateIcon,
      },
      {
        kind: "event",
        shortcut: "V",
        label: "Event",
        hint: "Something on your calendar",
        Icon: CalendarIcon,
      },
      {
        kind: "habit",
        shortcut: "H",
        label: "Habit",
        hint: "Something you do regularly",
        Icon: RepeatIcon,
      },
      {
        kind: "routine",
        shortcut: "U",
        label: "Routine",
        hint: "A checklist you run through",
        Icon: ChecklistIcon,
      },
      {
        kind: "project",
        shortcut: "J",
        label: "Project",
        hint: "A goal with its own tasks",
        Icon: FlagIcon,
      },
    ],
  },
  {
    title: "Wealth",
    items: [
      // Step 102: a transaction opens the keypad panel.
      {
        kind: "transaction",
        shortcut: "E",
        label: "Transaction",
        hint: "Money spent or received",
        Icon: DollarIcon,
      },
      {
        kind: "bill",
        shortcut: "B",
        label: "Bill",
        hint: "A recurring bill or subscription",
        Icon: ReceiptIcon,
      },
    ],
  },
  {
    title: "Life",
    items: [
      {
        kind: "trip",
        shortcut: "P",
        label: "Trip",
        hint: "Plan a trip and its budget",
        Icon: PlaneIcon,
      },
      {
        kind: "health",
        shortcut: "L",
        label: "Health log",
        hint: "Today’s sleep, energy and workout",
        Icon: HeartPulseIcon,
      },
      {
        kind: "book",
        shortcut: "K",
        label: "Book",
        hint: "Add to your reading list",
        Icon: BookIcon,
      },
      {
        kind: "recipe",
        shortcut: "R",
        label: "Recipe",
        hint: "Save a recipe",
        Icon: RecipeIcon,
      },
    ],
  },
];

/** Every kind the menu offers, in order (the command palette lists them as "New …" actions). */
export const NEW_KINDS = NEW_GROUPS.flatMap((g) => g.items);


/** The phone's + sheet: two big buttons, then the rest as a grid (kind -> the short name under its icon). */
export const PHONE_BIG = [
  ["transaction", "Expense"],
  ["task", "Task"],
];
export const PHONE_GRID = [
  ["bill", "Bill"],
  ["note", "Note"],
  ["date", "Date"],
  ["event", "Event"],
  ["habit", "Habit"],
  ["project", "Project"],
  ["trip", "Trip"],
  ["health", "Health log"],
  ["book", "Book"],
  ["recipe", "Recipe"],
  ["routine", "Routine"],
];
