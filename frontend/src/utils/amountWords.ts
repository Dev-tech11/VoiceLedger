const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];

const TENS = [
  "",
  "",
  "Twenty",
  "Thirty",
  "Forty",
  "Fifty",
  "Sixty",
  "Seventy",
  "Eighty",
  "Ninety",
];

function twoDigits(n: number): string {
  if (n < 20) return ONES[n];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return o ? `${TENS[t]} ${ONES[o]}` : TENS[t];
}

function threeDigits(n: number): string {
  const h = Math.floor(n / 100);
  const rem = n % 100;
  if (h && rem) return `${ONES[h]} Hundred ${twoDigits(rem)}`;
  if (h) return `${ONES[h]} Hundred`;
  return twoDigits(rem);
}

/** Convert an INR amount into Indian numbering words (Crore / Lakh / Thousand / Hundred). */
export function amountInWordsINR(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) {
    return "Rupees Zero Only";
  }

  const whole = Math.floor(amount);
  const paise = Math.round((amount - whole) * 100);

  const parts: string[] = [];
  let rem = whole;

  const crore = Math.floor(rem / 10_000_000);
  rem %= 10_000_000;
  const lakh = Math.floor(rem / 100_000);
  rem %= 100_000;
  const thousand = Math.floor(rem / 1_000);
  rem %= 1_000;

  if (crore) parts.push(`${threeDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (rem) parts.push(threeDigits(rem));

  const rupeesWords = parts.length ? parts.join(" ") : "Zero";
  if (paise > 0) {
    return `Rupees ${rupeesWords} and ${twoDigits(paise)} Paise Only`;
  }
  return `Rupees ${rupeesWords} Only`;
}
