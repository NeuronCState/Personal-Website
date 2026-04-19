package store

import (
	"encoding/json"
	"fmt"
	"log"
	"path/filepath"

	"github.com/blevesearch/bleve"
	"github.com/blevesearch/bleve/search/query"
)

// RequestLogDoc represents a document indexed in Bleve
type RequestLogDoc struct {
	ID        string `json:"id"`
	Method    string `json:"method"`
	Path      string `json:"path"`
	Status    int    `json:"status"`
	Duration  int64  `json:"duration_ms"`
	RemoteIP  string `json:"remote_ip"`
	UserAgent string `json:"user_agent"`
	Timestamp string `json:"timestamp"`
	User      string `json:"user"`
	Error     bool   `json:"error"`
	Location  string `json:"location"`
	Detail    string `json:"detail"`
}

type SearchStore struct {
	index bleve.Index
	path  string
}

var searchStore *SearchStore

func ptrFloat64(v float64) *float64 { return &v }

// InitSearchStore initializes or opens a Bleve index
func InitSearchStore(indexPath string) error {
	var err error
	searchStore = &SearchStore{path: indexPath}

	searchStore.index, err = bleve.Open(indexPath)
	if err == nil {
		log.Printf("[Bleve] Opened existing index at %s", indexPath)
		return nil
	}

	log.Printf("[Bleve] Creating new index at %s", indexPath)
	// Use default mapping - all string fields are indexed with standard analyzer
	// This is sufficient for basic full-text search on request logs
	searchStore.index, err = bleve.New(indexPath, bleve.NewIndexMapping())
	if err != nil {
		return fmt.Errorf("failed to create bleve index: %w", err)
	}
	return nil
}

// IndexLog indexes a single log record
func IndexLog(doc RequestLogDoc) error {
	if searchStore == nil || searchStore.index == nil {
		return nil
	}
	return searchStore.index.Index(doc.ID, doc)
}

// IndexLogAsync asynchronously indexes a log record
func IndexLogAsync(doc RequestLogDoc) {
	go func() {
		if err := IndexLog(doc); err != nil {
			log.Printf("[Bleve] Index error: %v", err)
		}
	}()
}

// Search performs a full-text search on indexed logs
func Search(queryStr string, page, perPage int) ([]RequestLogDoc, int64, error) {
	return SearchWithFilters(queryStr, "", "", "", page, perPage)
}

// SearchWithFilters performs a search with additional field filters
func SearchWithFilters(queryStr, method, path, status string, page, perPage int) ([]RequestLogDoc, int64, error) {
	if searchStore == nil || searchStore.index == nil {
		return nil, 0, fmt.Errorf("search index not initialized")
	}
	if page < 1 {
		page = 1
	}
	if perPage < 1 || perPage > 1000 {
		perPage = 100
	}

	var queries []query.Query

	if queryStr != "" {
		queries = append(queries, bleve.NewQueryStringQuery(queryStr))
	}
	if method != "" {
		queries = append(queries, bleve.NewTermQuery(method))
	}
	if path != "" {
		queries = append(queries, bleve.NewWildcardQuery(path))
	}
	if status != "" {
		var statusInt int
		fmt.Sscanf(status, "%d", &statusInt)
		if statusInt > 0 {
			queries = append(queries, bleve.NewNumericRangeQuery(
				ptrFloat64(float64(statusInt)),
				ptrFloat64(float64(statusInt)),
			))
		}
	}

	var bq query.Query
	if len(queries) == 0 {
		bq = bleve.NewMatchAllQuery()
	} else if len(queries) == 1 {
		bq = queries[0]
	} else {
		bq = bleve.NewConjunctionQuery(queries...)
	}

	search := bleve.NewSearchRequest(bq)
	search.From = (page - 1) * perPage
	search.Size = perPage
	search.SortBy([]string{"-timestamp"})

	result, err := searchStore.index.Search(search)
	if err != nil {
		return nil, 0, fmt.Errorf("search failed: %w", err)
	}

	var docs []RequestLogDoc
	for _, hit := range result.Hits {
		var doc RequestLogDoc
		if hit.Fields != nil {
			if source, ok := hit.Fields["_source"]; ok {
				if bytes, ok := source.([]byte); ok {
					json.Unmarshal(bytes, &doc)
				}
			}
		}
		if doc.ID == "" {
			doc.ID = hit.ID
		}
		docs = append(docs, doc)
	}

	return docs, int64(result.Total), nil
}

// Close closes the search index
func CloseSearchStore() error {
	if searchStore != nil && searchStore.index != nil {
		return searchStore.index.Close()
	}
	return nil
}

// GetSearchIndexPath returns the path to the search index
func GetSearchIndexPath(projectRoot string) string {
	return filepath.Join(projectRoot, "data", "search_index")
}
