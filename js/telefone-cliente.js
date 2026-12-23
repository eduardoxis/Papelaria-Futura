export function validarTelefoneCliente(valor = "") {
  if (typeof valor !== "string")
    throw Error("Informe o telefone do cliente como texto, com DDD.");
  const telefone = valor.trim(),
    digitos = telefone.replace(/\D/g, "");
  if (
    telefone &&
    (telefone.length > 30 ||
      !/^[+\d() .-]+$/.test(telefone) ||
      digitos.length < 10 ||
      digitos.length > 15)
  )
    throw Error("Informe o WhatsApp do cliente com DDD.");
  return telefone;
}
export function telefoneParaWhatsapp(valor) {
  const telefone = validarTelefoneCliente(valor),
    digitos = telefone.replace(/\D/g, "");
  if (!digitos) throw Error("Informe o WhatsApp do cliente com DDD.");
  return digitos.length <= 11 ? "55" + digitos : digitos;
}
