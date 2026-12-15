import { getPaginatedClients } from "@/db/queries/clients.queries";
import { getServerVisibilityScope } from "@/lib/rbac";
import { parsePagination } from "@/lib/pagination";
import { parseClientListParams } from "@/lib/table-filters";
import { TablePagination } from "@/components/shared/TablePagination";
import { ClientsClient } from "@/components/clients/ClientsClient";

export const dynamic = "force-dynamic";

export default async function ClientsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const scope = await getServerVisibilityScope();
  const params = await searchParams;
  const { page, pageSize, offset } = parsePagination(params);
  const { q, clientType, sort, direction } = parseClientListParams(params);
  const clientsPage = await getPaginatedClients(scope, {
    limit: pageSize,
    offset,
    q,
    clientType,
    sort,
    direction,
  });

  return (
    <ClientsClient
      clients={clientsPage.items}
      totalCount={clientsPage.totalCount}
      typeCounts={clientsPage.typeCounts}
      initialSearch={q}
      initialType={clientType || "all"}
      sort={sort}
      direction={direction}
      isAdmin={scope.role === "admin"}
      canEdit={scope.role === "admin" || scope.role === "management"}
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
