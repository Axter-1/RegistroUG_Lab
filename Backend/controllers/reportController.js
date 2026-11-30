import { conexion } from "../config/database.js";
import ExcelJS from "exceljs";
import { existsSync } from "node:fs";

export const generateReportByDate = async (req, res) => {
  const { fechaInicio, fechaFin } = req.params;
  try {
    const [rows] = await conexion.execute(
      "SELECT * FROM acceso WHERE fecha BETWEEN ? AND ?",
      [fechaInicio, fechaFin]
    );
    const reportBuffer = await generateExcelReport(rows);
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="Reporte_Accesos.xlsx"'
    );
    return res.send(reportBuffer);
  } catch (error) {
    console.error("Error al generar el reporte:", error);
    return res.status(500).json({ error: "Error al generar el reporte" });
  }
};

async function generateExcelReport(data) {
  const templatePath = "utils/Reports/Template_XLSX.xlsx";
  if (!existsSync(templatePath)) {
    throw new Error(`No existe la plantilla de Excel: ${templatePath}`);
  }

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(templatePath);

  const hojaPadre = workbook.getWorksheet(1);
  if (!hojaPadre) {
    throw new Error("No se encontró la primera hoja en la plantilla.");
  }

  const filasPorHoja = 30;
  const numeroHojas = Math.max(1, Math.ceil(data.length / filasPorHoja));

  for (let numeroHoja = 2; numeroHoja <= numeroHojas; numeroHoja++) {
    const nuevaHoja = workbook.addWorksheet(`Hoja ${numeroHoja}`);
    hojaPadre.eachRow({ includeEmpty: true }, (filaOrigen) => {
      const filaDestino = nuevaHoja.getRow(filaOrigen.number);
      filaOrigen.eachCell({ includeEmpty: true }, (celdaOrigen, numeroColumna) => {
        const celdaDestino = filaDestino.getCell(numeroColumna);
        celdaDestino.value = celdaOrigen.value;
        celdaDestino.style = { ...celdaOrigen.style };
      });
      filaDestino.height = filaOrigen.height;
    });

    hojaPadre.model.merges.forEach((rango) => {
      nuevaHoja.mergeCells(rango);
    });
    hojaPadre.getImages().forEach((imagen) => {
      nuevaHoja.addImage(imagen.imageId, imagen.range);
    });
  }

  for (let i = 0; i < data.length; i++) {
    const numeroHoja = Math.floor(i / filasPorHoja) + 1;
    const hoja =
      numeroHoja === 1
        ? hojaPadre
        : workbook.getWorksheet(`Hoja ${numeroHoja}`);
    if (!hoja) {
      throw new Error(`No se encontró la hoja ${numeroHoja} del reporte.`);
    }

    const numeroFila = (i % filasPorHoja) + 3;
    const fila = hoja.getRow(numeroFila);
    const registro = data[i];

    fila.getCell(2).value = i + 1;
    fila.getCell(3).value = registro.nua;
    fila.getCell(4).value = registro.id_laboratorio;
    fila.getCell(5).value = registro.id_grupo ?? "NO APLICA";
    fila.getCell(6).value = registro.id_uda ?? "NO APLICA";
    fila.getCell(7).value = registro.razon_entrada ?? "";
    fila.getCell(8).value = registro.hora_entrada;
    fila.getCell(9).value = registro.hora_salida ?? "";
    fila.getCell(10).value = registro.estado_salida;
    fila.getCell(11).value = registro.observaciones ?? "";

    const colorEstado = {
      Pendiente: "FFFFFF00",
      "Salida registrada": "FF00FF00",
    }[registro.estado_salida];
    if (colorEstado) {
      fila.getCell(10).fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: colorEstado },
      };
    }

    fila.commit();
  }

  return workbook.xlsx.writeBuffer();
}