/**
 * Mock data: Class 10 hall tickets for Sunrise Public School, Pune.
 * Deliberately includes the cases the review step should catch:
 * long exam-centre names (text doesn't fit), one extremely long one
 * (runs onto an extra page), a missing date of birth and a duplicated roll no.
 */

export const SCHOOL = {
  name: "Sunrise Public School",
  address: "Kothrud, Pune 411038 · Affiliated to SSC Board",
  exam: "HALL TICKET · TERM 2 EXAMINATION, OCTOBER 2026",
};

const CENTRE_HOME = "Sunrise Public School, Kothrud";
const CENTRE_B = "Abhinav Vidyalaya, Erandwane";
export const CENTRE_LONG =
  "Dnyanprabodhini Vidyalaya, Sadashiv Peth, Pune Central Exam Centre No. 4, Near Shaniwar Wada Bus Stop, Pune 411030";
const CENTRE_HUGE =
  "Maharashtra Education Society's Bhave High School and Junior College Annexe, Exam Centre No. 11 (Ground and First Floor Halls), Opposite Perugate Police Chowky, Sadashiv Peth, Pune 411030";

type Raw = [first: string, last: string, parent: string, div: string, dob: string, centre: string];

const RAW: Raw[] = [
  ["Riya", "Patil", "Suresh Patil", "B", "14/03/2011", CENTRE_LONG],
  ["Aarav", "Kulkarni", "Milind Kulkarni", "A", "02/07/2011", CENTRE_HOME],
  ["Sneha", "Joshi", "Prakash Joshi", "B", "21/11/2010", CENTRE_LONG],
  ["Kabir", "Deshmukh", "Anil Deshmukh", "C", "09/01/2011", CENTRE_HOME],
  ["Ananya", "Shinde", "Rajesh Shinde", "A", "30/05/2011", CENTRE_HOME],
  ["Omkar", "Pawar", "Sunil Pawar", "B", "17/08/2011", CENTRE_B],
  ["Isha", "Gokhale", "Vivek Gokhale", "C", "05/12/2010", CENTRE_HOME],
  ["Vihaan", "Jadhav", "Santosh Jadhav", "A", "23/04/2011", CENTRE_HOME],
  ["Tanvi", "More", "Ganesh More", "B", "", CENTRE_HOME],
  ["Arjun", "Mehta", "Nitin Mehta", "C", "11/02/2011", CENTRE_B],
  ["Saanvi", "Bhosale", "Dilip Bhosale", "A", "28/09/2011", CENTRE_HOME],
  ["Pranav", "Kale", "Ashok Kale", "B", "16/06/2011", CENTRE_LONG],
  ["Mrunal", "Sawant", "Vijay Sawant", "C", "03/10/2010", CENTRE_HOME],
  ["Aditya", "Chavan", "Ramesh Chavan", "A", "19/01/2011", CENTRE_HOME],
  ["Gauri", "Kadam", "Sanjay Kadam", "B", "07/07/2011", CENTRE_B],
  ["Rohan", "Nair", "Krishnan Nair", "C", "25/03/2011", CENTRE_HOME],
  ["Neha", "Iyer", "Subramanian Iyer", "A", "12/11/2010", CENTRE_HOME],
  ["Yash", "Gaikwad", "Prashant Gaikwad", "B", "08/05/2011", CENTRE_HOME],
  ["Aditi", "Phadke", "Mandar Phadke", "C", "29/08/2011", CENTRE_B],
  ["Shreyas", "Apte", "Hemant Apte", "A", "14/02/2011", CENTRE_HOME],
  ["Kavya", "Thakur", "Rajendra Thakur", "B", "01/06/2011", CENTRE_HOME],
  ["Atharva", "Mane", "Uday Mane", "C", "20/12/2010", CENTRE_HOME],
  ["Pooja", "Salunkhe", "Deepak Salunkhe", "A", "10/04/2011", CENTRE_B],
  ["Siddharth", "Rao", "Venkatesh Rao", "B", "06/09/2011", CENTRE_HOME],
  ["Rutuja", "Shirke", "Mahesh Shirke", "C", "27/01/2011", CENTRE_HOME],
  ["Harsh", "Verma", "Alok Verma", "A", "15/07/2011", CENTRE_HOME],
  ["Prachi", "Dixit", "Abhay Dixit", "B", "04/03/2011", CENTRE_LONG],
  ["Varun", "Shetty", "Ravi Shetty", "C", "22/10/2010", CENTRE_HOME],
  ["Janhavi", "Limaye", "Shrikant Limaye", "A", "13/05/2011", CENTRE_B],
  ["Kunal", "Bhagat", "Pramod Bhagat", "B", "31/08/2011", CENTRE_HOME],
  ["Sakshi", "Wagh", "Bharat Wagh", "C", "18/02/2011", CENTRE_HOME],
  ["Nikhil", "Pande", "Ajay Pande", "A", "09/11/2010", CENTRE_HOME],
  ["Manasi", "Ranade", "Sachin Ranade", "B", "26/06/2011", CENTRE_HUGE],
  ["Tejas", "Dhumal", "Kishor Dhumal", "C", "02/04/2011", CENTRE_HOME],
  ["Shruti", "Agarwal", "Manoj Agarwal", "A", "19/09/2011", CENTRE_B],
  ["Parth", "Karande", "Vilas Karande", "B", "07/01/2011", CENTRE_HOME],
  ["Ira", "Sathe", "Girish Sathe", "C", "24/07/2011", CENTRE_HOME],
  ["Advait", "Bapat", "Nilesh Bapat", "A", "11/12/2010", CENTRE_HOME],
  ["Diya", "Chaudhari", "Yogesh Chaudhari", "B", "29/03/2011", CENTRE_B],
  ["Soham", "Khare", "Ajit Khare", "C", "16/10/2011", CENTRE_HOME],
  ["Rhea", "Desai", "Paresh Desai", "A", "05/05/2011", CENTRE_HOME],
  ["Aryan", "Lokhande", "Sharad Lokhande", "B", "21/08/2011", CENTRE_HOME],
];

/** Column ids of the mock spreadsheet, in sheet order. */
export const COLUMNS = [
  { id: "roll", name: "Roll" },
  { id: "first", name: "First name" },
  { id: "last", name: "Last name" },
  { id: "hallTicket", name: "Hall ticket no." },
  { id: "class", name: "Class" },
  { id: "division", name: "Division" },
  { id: "seat", name: "Seat no." },
  { id: "dob", name: "DOB" },
  { id: "centre", name: "Exam centre" },
  { id: "parent", name: "Parent name" },
  { id: "phone", name: "Phone" },
] as const;

/** Index of the student who shares a roll number with the one before them. */
const DUPLICATE_ROLL_INDEX = 15;

export function buildStudentRows(): Record<string, string>[] {
  return RAW.map(([first, last, parent, div, dob, centre], i) => {
    const rollNo = 1042 + (i >= DUPLICATE_ROLL_INDEX ? i - 1 : i);
    return {
      roll: String(rollNo),
      first,
      last,
      hallTicket: `HT-2026-${1042 + i}`,
      class: "10",
      division: div,
      seat: `S-${218 + i}`,
      dob,
      centre,
      parent,
      phone: `98${String(22004410 + i * 7319).padStart(8, "0")}`,
    };
  });
}

/** Sheet rows that are completely empty (1-based sheet row numbers). */
export const EMPTY_ROW_NUMBERS = [19, 37];
