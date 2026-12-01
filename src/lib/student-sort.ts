import type { PipelineStage } from "mongoose";

type RawPipeline = Record<string, unknown>[];

const nullOnError = { onError: null, onNull: null };

function admissionSortExpression() {
  return {
    $let: {
      vars: {
        raw: { $ifNull: ["$admissionDate", { $ifNull: ["$dateOfAdmission", null] }] }
      },
      in: {
        $switch: {
          branches: [
            { case: { $eq: [{ $type: "$$raw" }, "date"] }, then: "$$raw" },
            { case: { $eq: [{ $type: "$$raw" }, "number"] }, then: { $toDate: "$$raw" } }
          ],
          default: {
            $cond: [
              { $eq: [{ $type: "$$raw" }, "string"] },
              {
                $let: {
                  vars: {
                    ymd: { $dateFromString: { dateString: "$$raw", format: "%Y-%m-%d", ...nullOnError } },
                    iso: { $dateFromString: { dateString: "$$raw", ...nullOnError } },
                    dmy: { $dateFromString: { dateString: "$$raw", format: "%d/%m/%Y", ...nullOnError } },
                    normalized: {
                      $dateFromString: {
                        dateString: {
                          $replaceAll: {
                            input: { $replaceAll: { input: "$$raw", find: ".", replacement: "/" } },
                            find: "-",
                            replacement: "/"
                          }
                        },
                        format: "%d/%m/%Y",
                        ...nullOnError
                      }
                    }
                  },
                  in: { $ifNull: ["$$ymd", { $ifNull: ["$$iso", { $ifNull: ["$$dmy", { $ifNull: ["$$normalized", "$createdAt"] }] }] }] }
                }
              },
              "$createdAt"
            ]
          }
        }
      }
    }
  };
}

const asPipeline = (stages: RawPipeline) => stages as unknown as PipelineStage[];

function fieldProjection(fields: string) {
  const projection: Record<string, unknown> = {};
  fields.split(/\s+/).filter(Boolean).forEach(field => { projection[field] = 1; });
  return projection;
}

export function studentAdmissionSortPipeline(filter: Record<string, unknown>, skip: number, limit: number, fields: string): PipelineStage[] {
  return asPipeline([
    { $match: filter },
    { $addFields: { _admissionSortAt: admissionSortExpression(), _createdAtSortAt: "$createdAt" } },
    { $sort: { _admissionSortAt: -1, _createdAtSortAt: -1, _id: -1 } },
    { $skip: skip },
    { $limit: limit },
    { $project: fieldProjection(fields) }
  ]);
}

export function studentIdCardSortPipeline(filter: Record<string, unknown>, skip: number, limit: number, fields: string): PipelineStage[] {
  return asPipeline([
    { $match: filter },
    {
      $addFields: {
        _hasIdCardNumber: {
          $cond: [
            {
              $or: [
                { $gt: [{ $strLenCP: { $ifNull: ["$idCardNumber", ""] } }, 0] },
                { $gt: [{ $strLenCP: { $ifNull: ["$idCardNo", ""] } }, 0] }
              ]
            },
            1,
            0
          ]
        },
        _idCardSerial: {
          $let: {
            vars: {
              serial: { $ifNull: ["$idCardSerial", 0] },
              matched: {
                $regexFind: {
                  input: { $ifNull: ["$idCardNumber", "$idCardNo", ""] },
                  regex: "[0-9]{1,6}$"
                }
              }
            },
            in: {
              $cond: [
                { $gt: ["$$serial", 0] },
                "$$serial",
                { $cond: [{ $ne: ["$$matched", null] }, { $toInt: "$$matched.match" }, 2147483647] }
              ]
            }
          }
        },
        _admissionSortAt: { $ifNull: ["$admissionDate", { $ifNull: ["$dateOfAdmission", "$createdAt"] }] },
        _createdAtSortAt: "$createdAt"
      }
    },
    { $sort: { _hasIdCardNumber: -1, _idCardSerial: 1, _admissionSortAt: -1, _createdAtSortAt: -1, _id: -1 } },
    { $skip: skip },
    { $limit: limit },
    { $project: fieldProjection(fields) }
  ]);
}

export function idCardIssueSortPipeline(filter: Record<string, unknown>, skip: number, limit: number): PipelineStage[] {
  return asPipeline([
    { $match: filter },
    {
      $addFields: {
        _idCardSerial: {
          $let: {
            vars: {
              matched: { $regexFind: { input: { $ifNull: ["$idCardNumber", ""] }, regex: "[0-9]{1,6}$" } }
            },
            in: {
              $cond: [
                { $ne: ["$$matched", null] },
                { $toInt: "$$matched.match" },
                2147483647
              ]
            }
          }
        }
      }
    },
    { $sort: { _idCardSerial: 1, _id: 1 } },
    { $skip: skip },
    { $limit: limit },
    { $project: { _idCardSerial: 0 } }
  ]);
}
