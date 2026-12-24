import { Card, CardContent } from "@/components/ui/card";
import { AlertCircle } from "lucide-react";
import { Link } from "wouter";

export default function NotFound() {
  return (
    <div className="min-h-screen w-full flex items-center justify-center night-not-found bg-gray-50">
      <Card className="w-full max-w-md mx-4">
        <CardContent className="pt-6">
          <div className="flex mb-4 gap-2 items-center">
            <AlertCircle className="h-8 w-8 text-red-500 shrink-0" />
            <h1 className="text-2xl font-bold text-gray-900">Страница не найдена</h1>
          </div>

          <p className="mt-4 text-sm text-gray-600">
            Возможно, страница была перемещена или удалена. Вы можете вернуться{" "}
            <Link href="/" className="underline underline-offset-2 text-gray-900">на главную</Link>{" "}
            или перейти{" "}
            <Link href="/catalog" className="underline underline-offset-2 text-gray-900">в каталог</Link>.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
