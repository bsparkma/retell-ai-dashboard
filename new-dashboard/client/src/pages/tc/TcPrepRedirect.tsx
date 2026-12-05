/**
 * /tc/cases/:id/prep — Consult Prep is retired (CB-1). Old links and
 * bookmarks land on the Consult Builder for the same case instead of a 404.
 */
import { Redirect, useParams } from "wouter";

export default function TcPrepRedirect() {
  const { id } = useParams<{ id: string }>();
  return <Redirect to={id ? `/tc/cases/${id}/consult` : "/tc"} replace />;
}
