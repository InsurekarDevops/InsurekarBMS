import { getPaginatedClients } from "@/db/queries/clients.queries";
import { getServerVisibilityScope } from "@/lib/rbac";
import { parsePagination } from "@/lib/pagination";
import { TablePagination } from "@/components/shared/TablePagination";
import { ClientsClient } from "@/components/clients/ClientsClient";

export const dynamic = "force-dynamic";

export default async function ClientsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const scope = await getServerVisibilityScope();
  const { page, pageSize, offset } = parsePagination(await searchParams);
  const clientsPage = await getPaginatedClients(scope, { limit: pageSize, offset });

  return (
    <ClientsClient
      clients={clientsPage.items}
      isAdmin={scope.role === "admin"}
      pagination={
        <TablePagination
          key="pagination"
          total={clientsPage.totalCount}
          page={page}
          pageSize={pageSize}
          unit="clients"
        />
      }
    />
  );
}
