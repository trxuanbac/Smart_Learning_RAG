import type {
  ClaimAssessment,
  QualityAssessment,
  QualityCriteria,
  QualityQuestion,
} from "../../../api/answerQualityApi";

export const criterionLabels: Record<keyof QualityCriteria, string> = {
  correctness: "Độ đúng",
  faithfulness: "Bám sát nguồn",
  relevance: "Đúng trọng tâm",
  completeness: "Đầy đủ",
  refusal: "Từ chối phù hợp",
};
export const supportLabels = {
  SUPPORTED: "Được hỗ trợ",
  PARTIALLY_SUPPORTED: "Hỗ trợ một phần",
  CONTRADICTED: "Mâu thuẫn với nguồn",
  NOT_SUPPORTED: "Không có hỗ trợ",
  NOT_VERIFIABLE: "Chưa xác minh",
} as const;
export const decisionLabels = {
  DRAFT: "Bản nháp",
  APPROVED: "Đã duyệt",
  NEEDS_REVISION: "Cần sửa",
} as const;

export function blankAssessment(): QualityAssessment {
  return {
    criteria: {
      correctness: null,
      faithfulness: null,
      relevance: null,
      completeness: null,
      refusal: null,
    },
    behavior: null,
    claims: [],
    claims_complete: false,
  };
}
export function blankClaim(index: number): ClaimAssessment {
  return {
    claim_id: `claim-${index}`,
    claim: "",
    answer_quote: "",
    evidence_ids: [],
    reason: "",
    support_status: "NOT_VERIFIABLE",
    evidence_quotes: [],
    citations: [],
    requires_citation: true,
    citation_reviewed: false,
  };
}
/** Validate exact evidence locally for useful feedback; the server remains authoritative. */
export function assessmentError(
  question: QualityQuestion,
  assessment: QualityAssessment,
): string | null {
  if (
    new Set(assessment.claims.map((claim) => claim.claim_id)).size !==
    assessment.claims.length
  )
    return "Mã luận điểm phải duy nhất.";
  for (const claim of assessment.claims) {
    if (!claim.claim.trim() || !claim.answer_quote.trim())
      return "Mỗi luận điểm cần nội dung và đoạn trích nguyên văn trong câu trả lời.";
    if (!question.system_answer.includes(claim.answer_quote))
      return "Đoạn trích của luận điểm phải có nguyên văn trong câu trả lời thực tế.";
    if ((claim.answer_start == null) !== (claim.answer_end == null))
      return "Hãy điền cả vị trí bắt đầu và kết thúc, hoặc để trống cả hai.";
    if (
      claim.answer_start != null &&
      (claim.answer_end! <= claim.answer_start ||
        Array.from(question.system_answer)
          .slice(claim.answer_start, claim.answer_end!)
          .join("") !== claim.answer_quote)
    )
      return "Vị trí bắt đầu/kết thúc chưa khớp đoạn trả lời nguyên văn.";
    if (
      claim.citation_reviewed &&
      claim.citations.some((citation) => citation.supports_claim === null)
    )
      return "Hãy chấm đầy đủ trích dẫn trước khi xác nhận đã kiểm tra.";
    if (
      ["SUPPORTED", "PARTIALLY_SUPPORTED", "CONTRADICTED"].includes(
        claim.support_status,
      ) &&
      !claim.evidence_quotes.length
    )
      return "Luận điểm được hỗ trợ hoặc mâu thuẫn cần bằng chứng nguyên văn.";
    for (const evidence of claim.evidence_quotes) {
      const source = question.sources.find(
        (item) => item.chunk_id === evidence.chunk_id,
      );
      if (
        !source ||
        !evidence.quote.trim() ||
        !source.text.includes(evidence.quote)
      )
        return "Bằng chứng phải có nguyên văn trong nguồn đã chọn.";
    }
    for (const citation of claim.citations) {
      if (
        !question.sources.some(
          (source) => source.chunk_id === citation.chunk_id,
        )
      )
        return "Trích dẫn phải thuộc các nguồn của câu trả lời này.";
      if (!citation.reason.trim())
        return "Hãy ghi lý do cho mỗi trích dẫn đã thêm vào bản chấm.";
      const source = question.sources.find(
        (item) => item.chunk_id === citation.chunk_id,
      )!;
      if (citation.supports_claim === true && !citation.quote?.trim())
        return "Trích dẫn được đánh giá có hỗ trợ cần đoạn bằng chứng nguyên văn.";
      if (citation.quote && !source.text.includes(citation.quote))
        return "Đoạn hỗ trợ trích dẫn phải có nguyên văn trong nguồn đã chọn.";
    }
  }
  return null;
}
