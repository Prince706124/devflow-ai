import type { Request, Response } from 'express'
import { getDatabaseHealth } from './health.service.js'

export async function getDatabaseHealthController(
  _req: Request,
  res: Response
): Promise<void> {

  const databaseHealth = await getDatabaseHealth()

  res.status(200).json({
    success: true,
    message: 'Database connected successfully',
    data: databaseHealth,
  })
}