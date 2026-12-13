/**
 * `exceljs/dist/exceljs.min.js` is the package's pre-bundled browser artifact.
 * It ships without type declarations, so reuse the package's own types.
 */
declare module "exceljs/dist/exceljs.min.js" {
  const ExcelJS: typeof import("exceljs");
  export default ExcelJS;
}
