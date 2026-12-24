import { EmptyDataIndicator } from "./EmptyDataIndicator";

export type NoSearchResultsProps = {
  /** What the list holds, in the plural: "metrics". */
  items: string;
  /** The search that found nothing. */
  query: string;
};

/**
 * A list whose search found nothing. Kept apart from the empty list, which offers to create the
 * first item: here there may be plenty (#330). It has no button either, since the search field has
 * its own to clear it.
 */
export const NoSearchResults = ({ items, query }: NoSearchResultsProps) => (
  <EmptyDataIndicator
    title={`No ${items} found`}
    description={`Nothing matches “${query}”. Try another search, or clear it.`}
  />
);
