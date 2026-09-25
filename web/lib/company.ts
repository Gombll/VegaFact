export type NewCompany = {
  name: string;
  ruc: string;
  legalName: string;
  tradeName: string;
  address: string;
  ubigeo: string;
  department: string;
  province: string;
  district: string;
  establishmentCode: string;
};

// Same RUC checksum and accepted prefixes as ApiFact's issuer schema.
export function validRuc(value: string): boolean {
  if (!/^(10|15|16|17|20)\d{9}$/.test(value)) return false;
  const weights = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const digit = (11 - weights.reduce((sum, weight, index) => sum + weight * Number(value[index]), 0) % 11) % 10;
  return digit === Number(value[10]);
}

export function parseNewCompany(input: Record<string, unknown>): NewCompany {
  const hasControlCharacter = (value: string) => {
    for (let index = 0; index < value.length; index++) {
      const code = value.charCodeAt(index);
      if (code < 32 && code !== 9 && code !== 10 && code !== 13) return true;
    }
    return false;
  };
  const field = (key: keyof NewCompany, max: number, optional = false) => {
    const value = input[key];
    if (typeof value !== 'string') throw new Error(`Falta ${key}.`);
    const trimmed = value.trim();
    if ((!optional && !trimmed) || trimmed.length > max || hasControlCharacter(trimmed))
      throw new Error(`Revisa el campo ${key}.`);
    return trimmed;
  };
  const company: NewCompany = {
    name: field('name', 100),
    ruc: field('ruc', 11),
    legalName: field('legalName', 200),
    tradeName: field('tradeName', 200, true),
    address: field('address', 200),
    ubigeo: field('ubigeo', 6),
    department: field('department', 100),
    province: field('province', 100),
    district: field('district', 100),
    establishmentCode: field('establishmentCode', 4),
  };
  if (!validRuc(company.ruc)) throw new Error('El RUC no es válido.');
  if (!/^\d{6}$/.test(company.ubigeo)) throw new Error('El ubigeo debe tener seis dígitos.');
  if (!/^\d{4}$/.test(company.establishmentCode)) throw new Error('El código de establecimiento debe tener cuatro dígitos.');
  return company;
}
