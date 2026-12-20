-- CreateTable
CREATE TABLE "CodeChunk" (
    "id" TEXT NOT NULL,
    "repositoryId" TEXT NOT NULL,
    "repositoryFileId" TEXT NOT NULL,
    "symbolName" TEXT NOT NULL,
    "symbolKind" TEXT NOT NULL,
    "startLine" INTEGER NOT NULL,
    "endLine" INTEGER NOT NULL,
    "content" TEXT NOT NULL,
    "chunkHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CodeChunk_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CodeChunk_repositoryId_idx" ON "CodeChunk"("repositoryId");

-- CreateIndex
CREATE INDEX "CodeChunk_repositoryId_symbolName_idx" ON "CodeChunk"("repositoryId", "symbolName");

-- CreateIndex
CREATE INDEX "CodeChunk_repositoryId_symbolKind_idx" ON "CodeChunk"("repositoryId", "symbolKind");

-- CreateIndex
CREATE UNIQUE INDEX "CodeChunk_repositoryFileId_chunkHash_key" ON "CodeChunk"("repositoryFileId", "chunkHash");

-- AddForeignKey
ALTER TABLE "CodeChunk" ADD CONSTRAINT "CodeChunk_repositoryId_fkey" FOREIGN KEY ("repositoryId") REFERENCES "Repository"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CodeChunk" ADD CONSTRAINT "CodeChunk_repositoryFileId_fkey" FOREIGN KEY ("repositoryFileId") REFERENCES "RepositoryFile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
