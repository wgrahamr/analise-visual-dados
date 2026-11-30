// Preparação da malha das UFs para a vista de mapa.
// Entrada: GeoJSON da API de malhas do IBGE (qualidade mínima, divisão por UF):
//   https://servicodados.ibge.gov.br/api/v3/malhas/paises/BR?formato=application/vnd.geo%2Bjson&qualidade=minima&intrarregiao=UF
// Saída: public/data/ufs.geojson, com sigla, nome e região em cada feição.
// Uso: node scripts/prepara-mapa.mjs <caminho-do-geojson-baixado>
import { readFileSync, writeFileSync } from "node:fs";
import { geoArea } from "d3";

// Código IBGE da UF -> [sigla, nome, região] (mesmas siglas de região da ANP).
const UFS = {
  11: ["RO", "Rondônia", "N"], 12: ["AC", "Acre", "N"], 13: ["AM", "Amazonas", "N"],
  14: ["RR", "Roraima", "N"], 15: ["PA", "Pará", "N"], 16: ["AP", "Amapá", "N"],
  17: ["TO", "Tocantins", "N"], 21: ["MA", "Maranhão", "NE"], 22: ["PI", "Piauí", "NE"],
  23: ["CE", "Ceará", "NE"], 24: ["RN", "Rio Grande do Norte", "NE"], 25: ["PB", "Paraíba", "NE"],
  26: ["PE", "Pernambuco", "NE"], 27: ["AL", "Alagoas", "NE"], 28: ["SE", "Sergipe", "NE"],
  29: ["BA", "Bahia", "NE"], 31: ["MG", "Minas Gerais", "SE"], 32: ["ES", "Espírito Santo", "SE"],
  33: ["RJ", "Rio de Janeiro", "SE"], 35: ["SP", "São Paulo", "SE"], 41: ["PR", "Paraná", "S"],
  42: ["SC", "Santa Catarina", "S"], 43: ["RS", "Rio Grande do Sul", "S"],
  50: ["MS", "Mato Grosso do Sul", "CO"], 51: ["MT", "Mato Grosso", "CO"],
  52: ["GO", "Goiás", "CO"], 53: ["DF", "Distrito Federal", "CO"],
};

const entrada = process.argv[2];
if (!entrada) throw new Error("Informe o caminho do GeoJSON baixado do IBGE.");
const geo = JSON.parse(readFileSync(entrada, "utf8"));

// O d3-geo trabalha na esfera e espera o anel externo no sentido HORÁRIO; o
// GeoJSON padrão (RFC 7946) usa o anti-horário. Se a área de uma feição der
// mais que meia esfera, os anéis estão invertidos para o d3: revertemos.
const inverte = (geom) => {
  const rev = (rings) => rings.map((r) => [...r].reverse());
  if (geom.type === "Polygon") geom.coordinates = rev(geom.coordinates);
  else if (geom.type === "MultiPolygon") geom.coordinates = geom.coordinates.map(rev);
};

const features = geo.features.map((f) => {
  const cod = Number(f.properties.codarea);
  const [sigla, nome, regiao] = UFS[cod] ?? [];
  if (!sigla) throw new Error(`Código de UF desconhecido: ${f.properties.codarea}`);
  if (geoArea(f) > 2 * Math.PI) inverte(f.geometry);
  return { type: "Feature", properties: { sigla, nome, regiao }, geometry: f.geometry };
});

writeFileSync("public/data/ufs.geojson", JSON.stringify({ type: "FeatureCollection", features }));
console.log(`${features.length} UFs gravadas em public/data/ufs.geojson`);
console.log("área máxima (esferorradianos):", Math.max(...features.map((f) => geoArea(f))).toFixed(4));
