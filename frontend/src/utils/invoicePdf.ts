import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";

/**
 * Render the HTML invoice element (using browser-native Tamil + English text shaping)
 * into an A4 PDF Blob/File with automatic multi-page slicing if content exceeds 1 page.
 */
export async function renderInvoicePdfBlob(element: HTMLElement): Promise<Blob> {
  if (typeof document !== "undefined" && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const canvas = await html2canvas(element, {
    scale: 2,
    backgroundColor: "#ffffff",
    useCORS: true,
    logging: false,
  });

  const imgData = canvas.toDataURL("image/png");
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 12;
  const maxImgWidth = pageWidth - margin * 2;
  const totalImgHeight = (canvas.height * maxImgWidth) / canvas.width;
  const usablePageHeight = pageHeight - margin * 2;

  let heightLeft = totalImgHeight;
  let positionY = margin;

  pdf.addImage(imgData, "PNG", margin, positionY, maxImgWidth, totalImgHeight);
  heightLeft -= usablePageHeight;

  while (heightLeft > 2) {
    positionY -= usablePageHeight;
    pdf.addPage();
    pdf.addImage(imgData, "PNG", margin, positionY, maxImgWidth, totalImgHeight);
    heightLeft -= usablePageHeight;
  }

  return pdf.output("blob");
}

export async function createInvoicePdfFile(
  element: HTMLElement,
  invoiceNumber: string
): Promise<File> {
  const blob = await renderInvoicePdfBlob(element);
  return new File([blob], `${invoiceNumber}.pdf`, { type: "application/pdf" });
}

export async function downloadInvoicePdf(
  element: HTMLElement,
  invoiceNumber: string
): Promise<void> {
  const blob = await renderInvoicePdfBlob(element);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${invoiceNumber}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
