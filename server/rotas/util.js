// Funções pequenas usadas por várias rotas

// Repassa erros de funções async para o tratador de erros do Express
const rota = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Limpa texto vindo de formulário (corta espaços e limita tamanho)
function texto(valor, max = 500) {
  if (valor === undefined || valor === null) return null;
  const limpo = String(valor).trim().slice(0, max);
  return limpo === '' ? null : limpo;
}

// Valida ID inteiro positivo (evita erro 500 no PostgreSQL com ":id" não numérico)
function idValido(valor) {
  if (!/^\d+$/.test(String(valor ?? ''))) return null;
  const n = Number(valor);
  return Number.isSafeInteger(n) && n > 0 && n <= 2147483647 ? n : null;
}

// Normaliza termo de busca (sem acentos, minúsculo) para combinar com sqlSemAcento()
function normalizarBusca(valor, max = 60) {
  return String(valor || '')
    .trim()
    .slice(0, max)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

// Deixa só os dígitos do telefone
function soDigitos(valor) {
  return valor ? String(valor).replace(/\D/g, '').slice(0, 13) : null;
}

function emailValido(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || ''));
}

function lerJSON(valor, padrao) {
  try {
    return valor ? JSON.parse(valor) : padrao;
  } catch {
    return padrao;
  }
}

module.exports = { rota, texto, idValido, normalizarBusca, soDigitos, emailValido, lerJSON };
