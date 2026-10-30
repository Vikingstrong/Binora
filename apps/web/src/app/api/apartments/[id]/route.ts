import { getPublicApartment } from "@/lib/public-apartments";
const error = (status: number, code: string, message: string) =>
  Response.json(
    { error: { code, message } },
    { status, headers: { "Cache-Control": "no-store" } },
  );
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      id,
    )
  )
    return error(400, "INVALID_REQUEST", "Некорректный запрос");
  try {
    const apartment = await getPublicApartment(id);
    return apartment
      ? Response.json(apartment, { headers: { "Cache-Control": "no-store" } })
      : error(404, "NOT_FOUND", "Объект не найден");
  } catch {
    return error(503, "UNAVAILABLE", "Сервис временно недоступен");
  }
}
