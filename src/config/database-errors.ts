import { Catch, Logger, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';

@Catch(QueryFailedError)
export class DatabaseErrors implements ExceptionFilter<QueryFailedError> {
  private readonly logger=new Logger(DatabaseErrors.name);
  catch(error:QueryFailedError,host:ArgumentsHost) {
    const driver=error.driverError as {code?:string};
    this.logger.error('Database operation failed'+(driver.code?' ('+driver.code+')':''));
    host.switchToHttp().getResponse<{status(code:number):{json(body:unknown):void}}>()
      .status(500).json({statusCode:500,message:'Internal server error'});
  }
}
